import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const resumo = (texto: string) => createHash("sha256").update(texto).digest();

/** Resposta de recusa se o pedido nao trouxer a chave de VK_API_KEY; null quando pode seguir. Sem a variavel configurada, fica fechado. */
export function recusarSemChaveVk(request: NextRequest): NextResponse | null {
  // trim: colar a chave na Vercel pode levar junto uma quebra de linha invisivel.
  const chave = process.env.VK_API_KEY?.trim();
  if (!chave) return NextResponse.json({ erro: "VK_API_KEY não configurada." }, { status: 503 });
  const enviada = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqual(resumo(enviada), resumo(chave))) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  return null;
}
