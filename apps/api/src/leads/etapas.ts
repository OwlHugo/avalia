import {
  avancarSePuder,
  type Etapa,
  EVENTO_DA_ETAPA,
  type MotivoPerda,
  moverEtapa,
} from '@avalia/dominio'
import { eq } from 'drizzle-orm'
import { leads } from '../banco/schema.ts'
import type { Executor } from '../deps.ts'
import { enfileirar } from '../fila/fila.ts'

type Lead = typeof leads.$inferSelect

/** Grava a etapa e, se ela é conversão (Lead, Schedule, Purchase), enfileira o evento para a Meta. */
const gravar = async (
  db: Executor,
  lead: Lead,
  etapa: Etapa,
  agora: Date,
  extra: Partial<Lead> = {},
) => {
  await db
    .update(leads)
    .set({ etapa, ...extra })
    .where(eq(leads.id, lead.id))
  if (EVENTO_DA_ETAPA[etapa] !== undefined) {
    await enfileirar(db, {
      clinicaId: lead.clinicaId,
      tipo: 'conversao',
      payload: { leadId: lead.id, etapa },
      chave: `conversao:${lead.id}:${etapa}`,
      executarEm: agora,
    })
  }
}

/** Movimento pedido pela equipe no painel: segue as regras do funil. */
export const moverLead = async (
  db: Executor,
  lead: Lead,
  para: Etapa,
  agora: Date,
  motivoPerda?: MotivoPerda,
): Promise<{ ok: true } | { ok: false; motivo: string }> => {
  const m = moverEtapa(lead.etapa, para, motivoPerda)
  if (!m.ok) return m
  await gravar(db, lead, m.etapa, agora, { motivoPerda: m.motivoPerda ?? null })
  return { ok: true }
}

/** Movimento por fato (IA respondeu, avaliação marcada): só avança, nunca regride. */
export const avancarLead = async (
  db: Executor,
  lead: Lead,
  alvo: Etapa,
  agora: Date,
): Promise<void> => {
  const etapa = avancarSePuder(lead.etapa, alvo)
  if (etapa !== lead.etapa) await gravar(db, lead, etapa, agora)
}

export const conversaoDoLeadNovo = (db: Executor, lead: Lead, agora: Date) =>
  enfileirar(db, {
    clinicaId: lead.clinicaId,
    tipo: 'conversao',
    payload: { leadId: lead.id, etapa: 'novo' },
    chave: `conversao:${lead.id}:novo`,
    executarEm: agora,
  })
