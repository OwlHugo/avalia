import {
  atender,
  type Decisao,
  descreverHorario,
  horariosLivres,
  type Intervalo,
  mesclarQualificacao,
  type SaidaModelo,
  type Turno,
} from '@avalia/dominio'
import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm'
import { clinicas, consultas, leads, mensagens } from '../banco/schema.ts'
import type { Deps, Executor } from '../deps.ts'
import { enfileirar } from '../fila/fila.ts'
import { avancarLead } from '../leads/etapas.ts'

/** Quantas mensagens anteriores o modelo vê. Mais que isso só encarece e não muda a resposta. */
const JANELA_CONVERSA = 20

export const ocupadosDaClinica = async (
  db: Executor,
  clinicaId: string,
  desde: Date,
): Promise<Intervalo[]> =>
  db
    .select({ inicio: consultas.inicio, fim: consultas.fim })
    .from(consultas)
    .where(
      and(
        eq(consultas.clinicaId, clinicaId),
        gte(consultas.fim, desde),
        inArray(consultas.status, ['agendada', 'confirmada']),
      ),
    )

/** Grava a mensagem que vai para o paciente e enfileira o envio. */
export const registrarSaida = async (
  db: Executor,
  lead: { id: string; clinicaId: string },
  autor: 'ia' | 'equipe',
  texto: string,
  agora: Date,
  detalhe?: Record<string, unknown>,
): Promise<void> => {
  const [m] = await db
    .insert(mensagens)
    .values({
      clinicaId: lead.clinicaId,
      leadId: lead.id,
      autor,
      texto,
      criadoEm: agora,
      ...(detalhe ? { detalhe } : {}),
    })
    .returning({ id: mensagens.id })
  if (!m) throw new Error('mensagem não gravada')
  await enfileirar(db, {
    clinicaId: lead.clinicaId,
    tipo: 'enviar_whatsapp',
    payload: { mensagemId: m.id },
    chave: `enviar:${m.id}`,
    executarEm: agora,
  })
}

const aplicarDecisao = async (
  deps: Deps,
  lead: typeof leads.$inferSelect,
  decisao: Decisao,
  saida: SaidaModelo | undefined,
): Promise<void> =>
  deps.db.transaction(async (tx) => {
    const agora = deps.relogio()
    if (decisao.acao === 'descadastrar') {
      await tx
        .update(leads)
        .set({ descadastrado: true, iaPausada: true })
        .where(eq(leads.id, lead.id))
      await registrarSaida(tx, lead, 'ia', decisao.textoAoPaciente, agora)
      return
    }
    const qualificacao = mesclarQualificacao(lead.qualificacao, decisao.qualificacao)
    if (decisao.acao === 'responder') {
      await tx.update(leads).set({ qualificacao }).where(eq(leads.id, lead.id))
      await registrarSaida(tx, lead, 'ia', decisao.texto, agora, { intencao: decisao.intencao })
      await avancarLead(tx, lead, 'em_atendimento', agora)
      return
    }
    await tx
      .update(leads)
      .set({ qualificacao, iaPausada: true, alerta: decisao.motivo })
      .where(eq(leads.id, lead.id))
    await registrarSaida(tx, lead, 'ia', decisao.textoAoPaciente, agora, {
      transferencia: decisao.motivo,
      ...(decisao.violacoes.length > 0 ? { violacoes: decisao.violacoes } : {}),
      // O que o modelo queria dizer e foi barrado: fica no painel para a equipe ver.
      ...(saida ? { respostaBarrada: saida.resposta } : {}),
    })
  })

/** Trabalho da fila: a IA responde a mensagem do paciente (ou passa para a equipe). */
export const responder = async (deps: Deps, payload: Record<string, unknown>): Promise<void> => {
  const leadId = String(payload['leadId'])
  const mensagemId = String(payload['mensagemId'])
  const [lead] = await deps.db.select().from(leads).where(eq(leads.id, leadId))
  if (!lead || lead.iaPausada || lead.descadastrado) return
  const historico = await deps.db
    .select()
    .from(mensagens)
    .where(eq(mensagens.leadId, leadId))
    .orderBy(desc(mensagens.criadoEm))
    .limit(JANELA_CONVERSA)
  // Paciente mandou várias mensagens seguidas: responde uma vez só, na última.
  const ultimaDoPaciente = historico.find((m) => m.autor === 'paciente')
  if (ultimaDoPaciente?.id !== mensagemId) return
  const [clinica] = await deps.db.select().from(clinicas).where(eq(clinicas.id, lead.clinicaId))
  if (!clinica) throw new Error(`clínica ${lead.clinicaId} não existe`)
  const agora = deps.relogio()
  const ocupados = await ocupadosDaClinica(deps.db, clinica.id, agora)
  const horarios = horariosLivres(clinica.regrasAgenda, ocupados, agora, 7)
    .slice(0, 6)
    .map((h) => descreverHorario(h, clinica.regrasAgenda.fusoMin))
  const turnos: Turno[] = historico
    .toReversed()
    .map((m) => ({ de: m.autor === 'paciente' ? 'paciente' : 'clinica', texto: m.texto }))
  let saida: SaidaModelo | undefined
  const decisao = await atender(
    { clinica: clinica.perfil, historico: turnos, qualificacao: lead.qualificacao, horarios },
    async (prompt) => {
      saida = await deps.llm.gerarResposta(prompt)
      return saida
    },
  )
  await aplicarDecisao(deps, lead, decisao, saida)
}

export const enviarWhatsApp = async (
  deps: Deps,
  payload: Record<string, unknown>,
): Promise<void> => {
  const [linha] = await deps.db
    .select({ m: mensagens, telefone: leads.telefone, numeroId: clinicas.whatsappNumeroId })
    .from(mensagens)
    .innerJoin(leads, eq(leads.id, mensagens.leadId))
    .innerJoin(clinicas, eq(clinicas.id, mensagens.clinicaId))
    .where(eq(mensagens.id, String(payload['mensagemId'])))
  if (!linha || linha.m.idExterno) return
  const wamid = await deps.whatsapp.enviarTexto(linha.numeroId, linha.telefone, linha.m.texto)
  await deps.db.update(mensagens).set({ idExterno: wamid }).where(eq(mensagens.id, linha.m.id))
}

export const historicoDoLead = (db: Executor, leadId: string) =>
  db.select().from(mensagens).where(eq(mensagens.leadId, leadId)).orderBy(asc(mensagens.criadoEm))
