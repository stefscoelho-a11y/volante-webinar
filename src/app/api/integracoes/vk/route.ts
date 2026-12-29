import { NextResponse, type NextRequest } from "next/server";
import { recusarSemChaveVk } from "@/lib/chaveVk";
import { buscarLeadsAulas, buscarResumoAulas } from "@/lib/resumoAulas";

export const dynamic = "force-dynamic";

/** Totais e leads (nome e WhatsApp) por aula pro painel do VK Metrics. */
export async function GET(request: NextRequest) {
  const recusa = recusarSemChaveVk(request);
  if (recusa) return recusa;
  const [aulas, leads] = await Promise.all([buscarResumoAulas(), buscarLeadsAulas()]);
  return NextResponse.json({ aulas, leads }, { headers: { "Cache-Control": "no-store" } });
}
