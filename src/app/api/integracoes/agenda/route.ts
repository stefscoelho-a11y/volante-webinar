import { NextResponse, type NextRequest } from "next/server";
import { buscarAgendaAulas } from "@/lib/agendaAulas";
import { recusarSemChaveVk } from "@/lib/chaveVk";

export const dynamic = "force-dynamic";

/** Datas das proximas aulas pro calendario do VK Metrics. Sem dado pessoal. */
export async function GET(request: NextRequest) {
  const recusa = recusarSemChaveVk(request);
  if (recusa) return recusa;
  return NextResponse.json({ agenda: await buscarAgendaAulas() }, { headers: { "Cache-Control": "no-store" } });
}
