import { prisma } from "@/lib/prisma";

// So os Auloes Rosto Firme (Clarissa Inaoka) vao pro painel do VK Metrics;
// webinarios de outros experts ficam de fora de proposito.
export const PREFIXO_SLUG = "web-clarissa-rosto-firme";
// Depois disso a aula para de ser reenviada: a presenca guarda uma linha por
// visitante, entao a aula da semana seguinte sobrescreve quem voltou.
const DIAS_ATUALIZAVEIS = 6;

export type ResumoAula = {
  slug: string;
  sessao: string;
  pitch_seg: number;
  duracao_seg: number;
  entraram: number;
  viram_oferta: number;
  clicaram: number;
  com_tempo: number;
  media_min: number;
  mediana_min: number;
  atraso_mediano_min: number;
  curva: number[];
  comentarios: number;
  comentaram: number;
  cadastros: number;
  convidados: number;
  replay_entraram: number;
  replay_viram_oferta: number;
  replay_clicaram: number;
};

/** Totais por aula recente, sem nenhum dado pessoal. `curva` = quantos chegaram a cada 5 minutos. */
export async function buscarResumoAulas(): Promise<ResumoAula[]> {
  return prisma.$queryRaw<ResumoAula[]>`
    WITH aulas AS (
      SELECT w.id, w.slug, w.pitch_timestamp_seconds AS pitch, w.video_duration_seconds AS dur, s.sessao,
        (s.sessao::timestamptz AT TIME ZONE 'UTC') AS inicio,
        LEAD(s.sessao::timestamptz AT TIME ZONE 'UTC') OVER (PARTITION BY w.id ORDER BY s.sessao) AS proxima
      FROM webinars w
      JOIN (SELECT DISTINCT webinar_id, sessao FROM eventos_funil WHERE sessao ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') s
        ON s.webinar_id = w.id
      WHERE w.slug LIKE ${PREFIXO_SLUG + "%"}
    ), recentes AS (
      SELECT * FROM aulas
      WHERE inicio <= (now() AT TIME ZONE 'UTC')
        AND inicio > (now() AT TIME ZONE 'UTC') - make_interval(days => ${DIAS_ATUALIZAVEIS}::int)
    )
    SELECT r.slug, r.sessao, r.pitch AS pitch_seg, r.dur AS duracao_seg,
      f.entraram, f.viram_oferta, f.clicaram,
      p.com_tempo, p.media_min, p.mediana_min, f.atraso_mediano_min, p.curva,
      c.comentarios, c.comentaram, l.cadastros, l.convidados,
      rp.replay_entraram, rp.replay_viram_oferta, rp.replay_clicaram
    FROM recentes r
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE tipo = 'entrou_sala')::int AS entraram,
        count(*) FILTER (WHERE tipo = 'chegou_pitch')::int AS viram_oferta,
        count(*) FILTER (WHERE tipo = 'clicou_cta')::int AS clicaram,
        coalesce(round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM criado_em - r.inicio) / 60)
          FILTER (WHERE tipo = 'entrou_sala'))::numeric), 0)::int AS atraso_mediano_min
      FROM eventos_funil WHERE webinar_id = r.id AND sessao = r.sessao
    ) f
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS com_tempo,
        coalesce(round(avg(vs) / 60), 0)::int AS media_min,
        coalesce(round((percentile_cont(0.5) WITHIN GROUP (ORDER BY vs) / 60)::numeric), 0)::int AS mediana_min,
        (SELECT array_agg(n ORDER BY m) FROM (
          SELECT m, (SELECT count(*)::int FROM presencas p2 JOIN eventos_funil e2
              ON e2.webinar_id = p2.webinar_id AND e2.visitante_id = p2.visitante_id AND e2.sessao = r.sessao AND e2.tipo = 'entrou_sala'
            WHERE p2.webinar_id = r.id AND p2.pagina = 'sala' AND p2.video_segundos >= m * 60) AS n
          FROM generate_series(0, 120, 5) m) z) AS curva
      FROM (SELECT p1.video_segundos AS vs FROM presencas p1 JOIN eventos_funil e1
          ON e1.webinar_id = p1.webinar_id AND e1.visitante_id = p1.visitante_id AND e1.sessao = r.sessao AND e1.tipo = 'entrou_sala'
        WHERE p1.webinar_id = r.id AND p1.pagina = 'sala') x
    ) p
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS comentarios, count(DISTINCT lead_id)::int AS comentaram
      FROM comentarios WHERE webinar_id = r.id AND sessao = r.sessao AND tipo = 'participante'
    ) c
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE origem <> 'convidado')::int AS cadastros,
        count(*) FILTER (WHERE origem = 'convidado')::int AS convidados
      FROM leads WHERE webinar_id = r.id AND entrou_em >= r.inicio - interval '3 hours'
        AND entrou_em < coalesce(r.proxima - interval '3 hours', 'infinity'::timestamp)
    ) l
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE tipo = 'entrou_sala')::int AS replay_entraram,
        count(*) FILTER (WHERE tipo = 'chegou_pitch')::int AS replay_viram_oferta,
        count(*) FILTER (WHERE tipo = 'clicou_cta')::int AS replay_clicaram
      FROM eventos_funil WHERE webinar_id = r.id AND sessao = 'replay' AND criado_em >= r.inicio
        AND criado_em < coalesce(r.proxima, 'infinity'::timestamp)
    ) rp
    ORDER BY r.inicio`;
}

export type LeadAula = {
  slug: string;
  sessao: string;
  id: string;
  nome: string;
  telefone: string;
  entrou_em: Date;
  oferta: boolean;
  clicou: boolean;
  replay: boolean;
  saida_min: number | null;
  comentarios: number;
};

/** Quem deixou WhatsApp em cada aula recente, uma linha por telefone. Contem dado pessoal: so sai pela rota com chave. */
export async function buscarLeadsAulas(): Promise<LeadAula[]> {
  return prisma.$queryRaw<LeadAula[]>`
    WITH aulas AS (
      SELECT w.id AS wid, w.slug, s.sessao,
        (s.sessao::timestamptz AT TIME ZONE 'UTC') AS inicio,
        LEAD(s.sessao::timestamptz AT TIME ZONE 'UTC') OVER (PARTITION BY w.id ORDER BY s.sessao) AS proxima
      FROM webinars w
      JOIN (SELECT DISTINCT webinar_id, sessao FROM eventos_funil WHERE sessao ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') s
        ON s.webinar_id = w.id
      WHERE w.slug LIKE ${PREFIXO_SLUG + "%"}
    ), recentes AS (
      SELECT * FROM aulas
      WHERE inicio <= (now() AT TIME ZONE 'UTC')
        AND inicio > (now() AT TIME ZONE 'UTC') - make_interval(days => ${DIAS_ATUALIZAVEIS}::int)
    ), participou AS (
      SELECT r.slug, r.sessao, e.lead_id FROM recentes r
      JOIN eventos_funil e ON e.webinar_id = r.wid AND e.sessao = r.sessao WHERE e.lead_id IS NOT NULL
      UNION
      SELECT r.slug, r.sessao, l.id FROM recentes r
      JOIN leads l ON l.webinar_id = r.wid AND l.entrou_em >= r.inicio - interval '3 hours'
        AND l.entrou_em < coalesce(r.proxima - interval '3 hours', 'infinity'::timestamp)
    ), x AS (
      SELECT p.slug, p.sessao, l.id, l.nome, regexp_replace(l.telefone, '[^0-9]', '', 'g') AS tel, l.entrou_em,
        EXISTS (SELECT 1 FROM eventos_funil e WHERE e.lead_id = l.id AND e.sessao = p.sessao AND e.tipo = 'chegou_pitch') AS oferta,
        EXISTS (SELECT 1 FROM eventos_funil e WHERE e.lead_id = l.id AND e.sessao IN (p.sessao, 'replay') AND e.tipo = 'clicou_cta') AS clicou,
        EXISTS (SELECT 1 FROM eventos_funil e WHERE e.lead_id = l.id AND e.sessao = 'replay') AS replay,
        (SELECT max(pr.video_segundos) / 60 FROM presencas pr WHERE pr.lead_id = l.id AND pr.pagina = 'sala') AS saida,
        (SELECT count(*) FROM comentarios c WHERE c.lead_id = l.id AND c.sessao = p.sessao AND c.tipo = 'participante') AS com
      FROM participou p JOIN leads l ON l.id = p.lead_id
      WHERE l.telefone ~ '[0-9]'
    )
    SELECT slug, sessao, min(id) AS id, (array_agg(nome ORDER BY entrou_em))[1] AS nome, tel AS telefone,
      min(entrou_em) AS entrou_em, bool_or(oferta) AS oferta, bool_or(clicou) AS clicou, bool_or(replay) AS replay,
      max(saida)::int AS saida_min, sum(com)::int AS comentarios
    FROM x GROUP BY slug, sessao, tel ORDER BY sessao, min(entrou_em)`;
}
