import {
  agendarLembretes,
  descreverHorario,
  type Etapa,
  eventoDaEtapa,
  intervaloDe,
  validarHorario,
} from '@avalia/dominio'
import { and, eq } from 'drizzle-orm'
import { ocupadosDaClinica, registrarSaida } from '../atendimento/responder.ts'
import { clinicas, consultas, leads, type StatusConsulta } from '../banco/schema.ts'
import { sha256 } from '../conversao/meta.ts'
import type { Deps } from '../deps.ts'
import { enfileirar } from '../fila/fila.ts'
import { avancarLead } from '../leads/etapas.ts'

export type ResultadoAgendamento =
  | { ok: true; consultaId: string }
  | {
      ok: false
      motivo: 'fora_do_expediente' | 'conflito' | 'antecedencia' | 'lead_nao_encontrado'
    }

/**
 * Marca a avaliação. A checagem de conflito roda dentro da transação junto com o insert; com
 * Postgres de verdade e várias recepcionistas, um índice de exclusão (tstzrange) fecharia a
 * corrida de vez.
 */
export const agendarAvaliacao = async (
  deps: Deps,
  clinicaId: string,
  leadId: string,
  inicio: Date,
): Promise<ResultadoAgendamento> =>
  deps.db.transaction(async (tx) => {
    const [linha] = await tx
      .select({ lead: leads, clinica: clinicas })
      .from(leads)
      .innerJoin(clinicas, eq(clinicas.id, leads.clinicaId))
      .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)))
    if (!linha) return { ok: false, motivo: 'lead_nao_encontrado' }
    const { lead, clinica } = linha
    const agora = deps.relogio()
    const regras = clinica.regrasAgenda
    const ocupados = await ocupadosDaClinica(tx, clinicaId, agora)
    const v = validarHorario(regras, ocupados, inicio, agora)
    if (!v.ok) return v
    const slot = intervaloDe(inicio, regras.duracaoMin)
    const [consulta] = await tx
      .insert(consultas)
      .values({ clinicaId, leadId, inicio: slot.inicio, fim: slot.fim })
      .returning({ id: consultas.id })
    if (!consulta) throw new Error('consulta não gravada')
    await avancarLead(tx, lead, 'avaliacao_agendada', agora)
    for (const l of agendarLembretes(inicio, agora, regras.fusoMin)) {
      await enfileirar(tx, {
        clinicaId,
        tipo: 'lembrete',
        payload: { consultaId: consulta.id, tipo: l.tipo },
        chave: `lembrete:${consulta.id}:${l.tipo}`,
        executarEm: l.quando,
      })
    }
    await registrarSaida(
      tx,
      lead,
      'equipe',
      `Prontinho! Sua avaliação ficou para ${descreverHorario(inicio, regras.fusoMin)}, em ${clinica.perfil.endereco}. Qualquer coisa é só chamar por aqui.`,
      agora,
    )
    return { ok: true, consultaId: consulta.id }
  })

const ETAPA_DO_STATUS: Partial<Record<StatusConsulta, Etapa>> = { compareceu: 'compareceu' }

export const mudarStatusConsulta = async (
  deps: Deps,
  clinicaId: string,
  consultaId: string,
  status: StatusConsulta,
): Promise<boolean> =>
  deps.db.transaction(async (tx) => {
    const [linha] = await tx
      .select({ consulta: consultas, lead: leads })
      .from(consultas)
      .innerJoin(leads, eq(leads.id, consultas.leadId))
      .where(and(eq(consultas.id, consultaId), eq(consultas.clinicaId, clinicaId)))
    if (!linha) return false
    await tx.update(consultas).set({ status }).where(eq(consultas.id, consultaId))
    const etapa = ETAPA_DO_STATUS[status]
    if (etapa) await avancarLead(tx, linha.lead, etapa, deps.relogio())
    return true
  })

/** Trabalho da fila: confirmação na véspera e lembrete 2h antes. */
export const lembrar = async (deps: Deps, payload: Record<string, unknown>): Promise<void> => {
  const [linha] = await deps.db
    .select({ consulta: consultas, lead: leads, clinica: clinicas })
    .from(consultas)
    .innerJoin(leads, eq(leads.id, consultas.leadId))
    .innerJoin(clinicas, eq(clinicas.id, consultas.clinicaId))
    .where(eq(consultas.id, String(payload['consultaId'])))
  if (!linha || !['agendada', 'confirmada'].includes(linha.consulta.status)) return
  if (linha.lead.descadastrado) return
  const quando = descreverHorario(linha.consulta.inicio, linha.clinica.regrasAgenda.fusoMin)
  const texto =
    payload['tipo'] === 'confirmacao'
      ? `Oi! Passando para confirmar sua avaliação na ${linha.clinica.perfil.nome}: ${quando}. Você confirma? Se precisar remarcar, é só responder aqui.`
      : `Lembrete: sua avaliação é hoje, ${quando}, em ${linha.clinica.perfil.endereco}. Até já!`
  await registrarSaida(deps.db, linha.lead, 'ia', texto, deps.relogio(), {
    lembrete: payload['tipo'],
  })
}

/** Trabalho da fila: manda a etapa para a API de Conversões da Meta. */
export const enviarConversao = async (
  deps: Deps,
  payload: Record<string, unknown>,
): Promise<void> => {
  const [lead] = await deps.db
    .select()
    .from(leads)
    .where(eq(leads.id, String(payload['leadId'])))
  if (!lead) return
  const evento = eventoDaEtapa(
    payload['etapa'] as Etapa,
    {
      id: lead.id,
      telefone: lead.telefone,
      ...(lead.email ? { email: lead.email } : {}),
      ...(lead.idLeadMeta ? { idLeadMeta: lead.idLeadMeta } : {}),
    },
    deps.relogio(),
    sha256,
    lead.valorOrcamentoCentavos ?? undefined,
  )
  if (evento) await deps.conversoes.enviar(evento)
}
