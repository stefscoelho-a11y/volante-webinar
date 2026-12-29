"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { verificarSenha } from "@/lib/senha";
import {
  ADMIN_COOKIE_NAME,
  cookieDeAdmin,
  cookieDeMembro,
  DURACAO_SESSAO_SEGUNDOS,
  senhaDeAdminCorreta,
} from "@/lib/adminAuth";
import { chaveDoIp, dentroDoLimite, zerarLimite } from "@/lib/limiteUso";

const MAX_TENTATIVAS = 10;
const JANELA_TENTATIVAS_SEGUNDOS = 15 * 60;

/** So aceita destino dentro do painel: um link de login nao pode mandar pra outro site. */
function destinoSeguro(next: string | undefined): string {
  return next && /^\/admin(?:[/?]|$)/.test(next) && !next.includes("\\") ? next : "/admin/webinars";
}

async function salvarCookieSessao(valor: string) {
  (await cookies()).set(ADMIN_COOKIE_NAME, valor, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DURACAO_SESSAO_SEGUNDOS,
  });
}

/**
 * Email em branco = login da conta admin principal (so senha, comparada com
 * ADMIN_PASSWORD). Email preenchido = login de um membro da equipe.
 */
export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const senha = String(formData.get("senha") ?? "");
  const next = destinoSeguro(formData.get("next")?.toString());

  const chaveLimite = await chaveDoIp("login");
  if (!(await dentroDoLimite(chaveLimite, MAX_TENTATIVAS, JANELA_TENTATIVAS_SEGUNDOS))) {
    redirect(`/admin/login?erro=limite&next=${encodeURIComponent(next)}`);
  }

  if (!email) {
    if (senhaDeAdminCorreta(senha)) {
      await zerarLimite(chaveLimite);
      await salvarCookieSessao(cookieDeAdmin());
      redirect(next);
    }
  } else if (senha) {
    const membro = await prisma.membro.findUnique({ where: { email } });
    if (membro && verificarSenha(senha, membro.senhaHash)) {
      await zerarLimite(chaveLimite);
      await salvarCookieSessao(cookieDeMembro(membro));
      redirect(next);
    }
  }

  redirect(`/admin/login?erro=1&next=${encodeURIComponent(next)}`);
}

export async function logout() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE_NAME);
  redirect("/admin/login");
}
