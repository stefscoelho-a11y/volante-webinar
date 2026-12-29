import { prisma } from "@/lib/prisma";
import { PREFIXO_SLUG } from "@/lib/resumoAulas";
import { duracaoEfetivaSegundos, getOcorrenciasAgendadoNoIntervalo, type RepeticaoAgendado } from "@/lib/scheduling";

const DIA_MS = 24 * 60 * 60 * 1000;
const DIAS_A_FRENTE = 90;

export type AulaAgendada = { slug: string; sessao: string; duracao_seg: number };

/** Aulas dos webinarios ativos com data marcada, de ontem (cobre a que esta no ar) ate 90 dias a frente. */
export async function buscarAgendaAulas(agora: Date = new Date()): Promise<AulaAgendada[]> {
  const webinars = await prisma.webinar.findMany({
    where: { slug: { startsWith: PREFIXO_SLUG }, ativo: true, tipoAgendamento: "agendado" },
  });
  return webinars
    .flatMap((w) =>
      w.agendadoDataHoraInicio
        ? getOcorrenciasAgendadoNoIntervalo(
            w.agendadoDataHoraInicio,
            (w.agendadoRepeticao ?? "nenhuma") as RepeticaoAgendado,
            w.agendadoDataHoraFim,
            w.agendadoPausado,
            new Date(agora.getTime() - DIA_MS),
            new Date(agora.getTime() + DIAS_A_FRENTE * DIA_MS),
          ).map((data) => ({
            slug: w.slug,
            sessao: data.toISOString(),
            duracao_seg: duracaoEfetivaSegundos(w.videoDurationSeconds, w.agendadoDuracaoMaximaSegundos),
          }))
        : [],
    )
    .sort((a, b) => a.sessao.localeCompare(b.sessao));
}
