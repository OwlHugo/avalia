/**
 * O que a clínica precisa saber do lead antes da avaliação. A IA vai preenchendo durante a
 * conversa; a recepção vê a temperatura e liga primeiro para quem está quente.
 */
export const PRAZOS = [
  'ate_3_meses',
  'de_3_a_6_meses',
  'mais_de_6_meses',
  'so_pesquisando',
] as const
export type Prazo = (typeof PRAZOS)[number]

export interface Qualificacao {
  readonly procedimento?: string
  readonly cidade?: string
  readonly prazo?: Prazo
  readonly jaConsultou?: boolean
}

export type Temperatura = 'quente' | 'morno' | 'frio'

/** Junta o que já se sabia com o que a IA acabou de entender; resposta nova vence. */
export const mesclarQualificacao = (atual: Qualificacao, nova: Qualificacao): Qualificacao => {
  const resultado: { -readonly [K in keyof Qualificacao]: Qualificacao[K] } = { ...atual }
  if (nova.procedimento !== undefined) resultado.procedimento = nova.procedimento
  if (nova.cidade !== undefined) resultado.cidade = nova.cidade
  if (nova.prazo !== undefined) resultado.prazo = nova.prazo
  if (nova.jaConsultou !== undefined) resultado.jaConsultou = nova.jaConsultou
  return resultado
}

export const temperatura = (q: Qualificacao): Temperatura => {
  if (q.procedimento === undefined || q.prazo === 'so_pesquisando') return 'frio'
  if (q.prazo === 'ate_3_meses') return 'quente'
  return q.prazo === 'mais_de_6_meses' ? 'frio' : 'morno'
}

/** Próxima coisa que vale perguntar, na ordem que mais ajuda a recepção. */
export const proximaPergunta = (q: Qualificacao): keyof Qualificacao | undefined => {
  if (q.procedimento === undefined) return 'procedimento'
  if (q.prazo === undefined) return 'prazo'
  if (q.cidade === undefined) return 'cidade'
  return undefined
}
