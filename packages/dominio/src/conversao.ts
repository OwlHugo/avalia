import type { Etapa } from './funil.ts'

/**
 * Eventos para a API de Conversões da Meta, para o anúncio aprender com quem de fato marcou
 * avaliação e fechou cirurgia, não só com quem mandou mensagem.
 *
 * O event_id sai do lead + etapa: se o envio for repetido (fila tentando de novo), a Meta
 * descarta a cópia em vez de contar duas vezes.
 */
export const EVENTO_DA_ETAPA: Partial<Readonly<Record<Etapa, NomeEvento>>> = {
  novo: 'Lead',
  avaliacao_agendada: 'Schedule',
  fechado: 'Purchase',
}

export type NomeEvento = 'Lead' | 'Schedule' | 'Purchase'

export interface EventoConversao {
  readonly event_name: NomeEvento
  readonly event_time: number
  readonly event_id: string
  readonly action_source: 'system_generated'
  readonly user_data: {
    readonly ph: readonly string[]
    readonly em?: readonly string[]
    readonly lead_id?: string
  }
  readonly custom_data?: { readonly currency: 'BRL'; readonly value: number }
}

export interface DadosLeadConversao {
  readonly id: string
  /** E.164, ex.: +5566996932147. */
  readonly telefone: string
  readonly email?: string
  /** Id do lead quando veio de formulário de anúncio da Meta. */
  readonly idLeadMeta?: string
}

/**
 * Monta o evento da etapa, ou nada se a etapa não gera conversão. `sha256` entra por parâmetro
 * para o domínio não depender de I/O; a Meta exige telefone só com dígitos e e-mail minúsculo
 * antes do hash.
 */
export const eventoDaEtapa = (
  etapa: Etapa,
  lead: DadosLeadConversao,
  quando: Date,
  sha256: (texto: string) => string,
  valorCentavos?: number,
): EventoConversao | undefined => {
  const nome = EVENTO_DA_ETAPA[etapa]
  if (nome === undefined) return undefined
  return {
    event_name: nome,
    event_time: Math.floor(quando.getTime() / 1000),
    event_id: `${lead.id}:${etapa}`,
    action_source: 'system_generated',
    user_data: {
      ph: [sha256(lead.telefone.replace(/\D/g, ''))],
      ...(lead.email ? { em: [sha256(lead.email.trim().toLowerCase())] } : {}),
      ...(lead.idLeadMeta ? { lead_id: lead.idLeadMeta } : {}),
    },
    ...(nome === 'Purchase' && valorCentavos !== undefined
      ? { custom_data: { currency: 'BRL' as const, value: valorCentavos / 100 } }
      : {}),
  }
}
