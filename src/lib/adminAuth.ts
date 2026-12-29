import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { Membro } from "@/generated/prisma/client";

/**
 * Sessao do painel admin: a conta admin principal (senha em ADMIN_PASSWORD)
 * ou um membro da equipe (login proprio, email + senha). O cookie guarda
 * "admin:<expiracao>.<assinatura>" ou "membro:<sessionToken>" - o proxy (src/proxy.ts) faz a
 * mesma checagem pra proteger as rotas /admin/*.
 *
 * A constante do nome do cookie mora aqui (nao em src/proxy.ts) pra evitar
 * import circular: o proxy importa lerSessao() daqui.
 */

export const ADMIN_COOKIE_NAME = "admin_auth";

export type Sessao = { tipo: "admin" } | { tipo: "membro"; membro: Membro };

const PREFIXO_ADMIN = "admin:";
const PREFIXO_MEMBRO = "membro:";

export const DURACAO_SESSAO_SEGUNDOS = 60 * 60 * 24 * 7;

function iguais(a: string, b: string): boolean {
  const resumo = (valor: string) => createHash("sha256").update(valor).digest();
  return timingSafeEqual(resumo(a), resumo(b));
}

export function senhaDeAdminCorreta(senha: string): boolean {
  const esperada = process.env.ADMIN_PASSWORD;
  return Boolean(esperada) && iguais(senha, esperada!);
}

// A chave sai da propria ADMIN_PASSWORD: trocar a senha derruba na hora as
// sessoes abertas. scrypt (lento de proposito) dificulta descobrir a senha a
// partir de um cookie vazado; por isso o resultado fica em memoria.
let chaveEmCache: { senha: string; chave: Buffer } | null = null;

function assinar(expiraEm: string): string | null {
  const senha = process.env.ADMIN_PASSWORD;
  if (!senha) return null;
  if (chaveEmCache?.senha !== senha) {
    chaveEmCache = { senha, chave: scryptSync(senha, "volante-webinar:sessao-admin", 32) };
  }
  return createHmac("sha256", chaveEmCache.chave).update(`admin:${expiraEm}`).digest("hex");
}

/** Sessao assinada e com validade - a senha nunca vai pro navegador. */
export function cookieDeAdmin(): string {
  const expiraEm = String(Date.now() + DURACAO_SESSAO_SEGUNDOS * 1000);
  const assinatura = assinar(expiraEm);
  if (!assinatura) throw new Error("ADMIN_PASSWORD não configurada.");
  return `${PREFIXO_ADMIN}${expiraEm}.${assinatura}`;
}

function cookieDeAdminValido(valor: string): boolean {
  const partes = /^(\d{1,15})\.([0-9a-f]{64})$/.exec(valor);
  if (!partes || Number(partes[1]) <= Date.now()) return false;
  const esperada = assinar(partes[1]);
  return esperada !== null && iguais(partes[2], esperada);
}

export function cookieDeMembro(membro: Membro): string {
  return `${PREFIXO_MEMBRO}${membro.sessionToken}`;
}

/** Usado pelo proxy (fora de um Server Component/Action) e pelas checagens abaixo. */
export async function lerSessao(valorCookie: string | undefined): Promise<Sessao | null> {
  if (!valorCookie) return null;

  if (valorCookie.startsWith(PREFIXO_ADMIN)) {
    return cookieDeAdminValido(valorCookie.slice(PREFIXO_ADMIN.length)) ? { tipo: "admin" } : null;
  }

  if (valorCookie.startsWith(PREFIXO_MEMBRO)) {
    const token = valorCookie.slice(PREFIXO_MEMBRO.length);
    if (!token) return null;
    const membro = await prisma.membro.findUnique({ where: { sessionToken: token } });
    return membro ? { tipo: "membro", membro } : null;
  }

  return null;
}

export async function getSessao(): Promise<Sessao | null> {
  const valor = (await cookies()).get(ADMIN_COOKIE_NAME)?.value;
  return lerSessao(valor);
}

/**
 * Confere qualquer sessao valida (admin ou membro) dentro de server actions e
 * rotas. O proxy so protege os caminhos /admin, mas uma server action pode
 * ser chamada de qualquer caminho - entao a checagem precisa estar na
 * propria action.
 */
export async function exigirAdmin(): Promise<Sessao> {
  const sessao = await getSessao();
  if (!sessao) throw new Error("Não autorizado.");
  return sessao;
}

/** So a conta admin principal pode adicionar ou remover membros da equipe. */
export async function exigirAdminPrincipal(): Promise<void> {
  const sessao = await exigirAdmin();
  if (sessao.tipo !== "admin") throw new Error("Só a conta admin principal pode gerenciar a equipe.");
}
