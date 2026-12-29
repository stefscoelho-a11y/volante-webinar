import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

/**
 * Limite de uso por janela de tempo, guardado no banco porque na Vercel cada
 * requisicao pode cair numa instancia diferente (memoria nao serve).
 */

/** Conta mais um uso da chave e diz se ainda esta dentro do limite. */
export async function dentroDoLimite(chave: string, maximo: number, janelaSegundos: number): Promise<boolean> {
  const agora = new Date();
  const inicioMinimo = new Date(agora.getTime() - janelaSegundos * 1000);
  // Uma consulta so, atomica: requisicoes simultaneas nao furam o limite
  const [linha] = await prisma.$queryRaw<{ contagem: number }[]>`
    INSERT INTO "limites_uso" ("chave", "inicio", "contagem")
    VALUES (${chave}, ${agora}, 1)
    ON CONFLICT ("chave") DO UPDATE SET
      "contagem" = CASE WHEN "limites_uso"."inicio" <= ${inicioMinimo} THEN 1 ELSE "limites_uso"."contagem" + 1 END,
      "inicio" = CASE WHEN "limites_uso"."inicio" <= ${inicioMinimo} THEN EXCLUDED."inicio" ELSE "limites_uso"."inicio" END
    RETURNING "contagem"`;

  // Faxina ocasional: nenhuma janela passa de um dia
  if (Math.random() < 0.01) {
    await prisma.limiteUso.deleteMany({ where: { inicio: { lt: new Date(agora.getTime() - 24 * 60 * 60 * 1000) } } });
  }
  return linha.contagem <= maximo;
}

export async function zerarLimite(chave: string): Promise<void> {
  await prisma.limiteUso.deleteMany({ where: { chave } });
}

/** Identifica a origem pelo IP (a Vercel sobrescreve esses headers), sem gravar o IP em si. */
export async function chaveDoIp(prefixo: string): Promise<string> {
  const lista = await headers();
  const ip = lista.get("x-real-ip") ?? lista.get("x-forwarded-for")?.split(",")[0].trim() ?? "desconhecido";
  return `${prefixo}:${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
}
