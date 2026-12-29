import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { buscarLeadsAulas, buscarResumoAulas } from "@/lib/resumoAulas";

export const dynamic = "force-dynamic";

const resumo = (texto: string) => createHash("sha256").update(texto).digest();

/** Totais e leads (nome e WhatsApp) por aula pro painel do VK Metrics. Exige a chave de VK_API_KEY; sem ela configurada, fica fechado. */
export async function GET(request: NextRequest) {
  // trim: colar a chave na Vercel pode levar junto uma quebra de linha invisivel.
  const chave = process.env.VK_API_KEY?.trim();
  if (!chave) return NextResponse.json({ erro: "VK_API_KEY não configurada." }, { status: 503 });
  const enviada = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqual(resumo(enviada), resumo(chave))) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  const [aulas, leads] = await Promise.all([buscarResumoAulas(), buscarLeadsAulas()]);
  return NextResponse.json({ aulas, leads }, { headers: { "Cache-Control": "no-store" } });
}
