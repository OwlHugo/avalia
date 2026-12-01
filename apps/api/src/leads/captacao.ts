import { normalizarTelefone } from '@avalia/dominio'
import { and, eq } from 'drizzle-orm'
import { leads, mensagens, type Origem } from '../banco/schema.ts'
import type { Deps, Executor } from '../deps.ts'
import { enfileirar } from '../fila/fila.ts'
import type { MensagemRecebida } from '../whatsapp/whatsapp.ts'
import { conversaoDoLeadNovo } from './etapas.ts'

type Lead = typeof leads.$inferSelect

export interface DadosContato {
  readonly clinicaId: string
  readonly telefone: string
  readonly nome?: string | undefined
  readonly email?: string | undefined
  readonly origem: Origem
  readonly idLeadMeta?: string | undefined
}

/**
 * Acha o lead pelo telefone ou cria. O mesmo paciente costuma chegar pelo anúncio e depois pelo
 * WhatsApp: o telefone normalizado junta os dois num lead só.
 */
export const acharOuCriarLead = async (
  db: Executor,
  dados: DadosContato,
  agora: Date,
): Promise<{ lead: Lead; novo: boolean } | { erro: 'telefone_invalido' }> => {
  const telefone = normalizarTelefone(dados.telefone)
  if (telefone === undefined) return { erro: 'telefone_invalido' }
  const [criado] = await db
    .insert(leads)
    .values({
      clinicaId: dados.clinicaId,
      telefone,
      nome: dados.nome ?? null,
      email: dados.email ?? null,
      origem: dados.origem,
      idLeadMeta: dados.idLeadMeta ?? null,
      criadoEm: agora,
    })
    .onConflictDoNothing({ target: [leads.clinicaId, leads.telefone] })
    .returning()
  if (criado) {
    await conversaoDoLeadNovo(db, criado, agora)
    return { lead: criado, novo: true }
  }
  const [existente] = await db
    .select()
    .from(leads)
    .where(and(eq(leads.clinicaId, dados.clinicaId), eq(leads.telefone, telefone)))
  if (!existente) throw new Error('lead sumiu entre o insert e o select')
  // Completa o que o lead antigo não tinha (nome do formulário, e-mail, id do anúncio).
  const complemento = {
    ...(existente.nome === null && dados.nome ? { nome: dados.nome } : {}),
    ...(existente.email === null && dados.email ? { email: dados.email } : {}),
    ...(existente.idLeadMeta === null && dados.idLeadMeta ? { idLeadMeta: dados.idLeadMeta } : {}),
  }
  if (Object.keys(complemento).length > 0) {
    await db.update(leads).set(complemento).where(eq(leads.id, existente.id))
  }
  return { lead: { ...existente, ...complemento }, novo: false }
}

/**
 * Mensagem do paciente: grava, e se a IA está ligada para esse lead, agenda a resposta.
 * O wamid é único: webhook repetido pela Meta não duplica mensagem nem resposta.
 */
export const receberMensagem = async (
  deps: Deps,
  clinicaId: string,
  msg: MensagemRecebida,
): Promise<'gravada' | 'repetida' | 'telefone_invalido'> =>
  deps.db.transaction(async (tx) => {
    const r = await acharOuCriarLead(
      tx,
      {
        clinicaId,
        telefone: msg.de,
        nome: msg.nome,
        origem: 'whatsapp',
      },
      deps.relogio(),
    )
    if ('erro' in r) return 'telefone_invalido'
    const [gravada] = await tx
      .insert(mensagens)
      .values({
        clinicaId,
        leadId: r.lead.id,
        autor: 'paciente',
        texto: msg.texto,
        idExterno: msg.idExterno,
        criadoEm: msg.quando,
      })
      .onConflictDoNothing({ target: mensagens.idExterno })
      .returning()
    if (!gravada) return 'repetida'
    await tx.update(leads).set({ ultimaMensagemEm: msg.quando }).where(eq(leads.id, r.lead.id))
    if (!r.lead.iaPausada && !r.lead.descadastrado) {
      await enfileirar(tx, {
        clinicaId,
        tipo: 'responder',
        payload: { leadId: r.lead.id, mensagemId: gravada.id },
        chave: `responder:${gravada.id}`,
        executarEm: deps.relogio(),
      })
    }
    return 'gravada'
  })
