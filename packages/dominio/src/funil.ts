/**
 * Funil de uma clínica de cirurgia plástica. O lead entra por anúncio, formulário ou WhatsApp,
 * passa pela avaliação (a primeira consulta, onde o cirurgião indica ou não o procedimento) e só
 * depois recebe orçamento. "Fechado" = cirurgia marcada.
 */
export const ETAPAS = [
  'novo',
  'em_atendimento',
  'avaliacao_agendada',
  'compareceu',
  'orcamento_enviado',
  'fechado',
  'perdido',
] as const
export type Etapa = (typeof ETAPAS)[number]

export const NOME_ETAPA: Readonly<Record<Etapa, string>> = {
  novo: 'Novo',
  em_atendimento: 'Em atendimento',
  avaliacao_agendada: 'Avaliação agendada',
  compareceu: 'Compareceu',
  orcamento_enviado: 'Orçamento enviado',
  fechado: 'Cirurgia fechada',
  perdido: 'Perdido',
}

export const MOTIVOS_PERDA = [
  'sem_resposta',
  'preco',
  'sem_indicacao_medica',
  'escolheu_outra_clinica',
  'adiou',
  'faltou_avaliacao',
] as const
export type MotivoPerda = (typeof MOTIVOS_PERDA)[number]

const SEGUINTES: Readonly<Record<Etapa, readonly Etapa[]>> = {
  novo: ['em_atendimento', 'avaliacao_agendada', 'perdido'],
  em_atendimento: ['avaliacao_agendada', 'perdido'],
  avaliacao_agendada: ['compareceu', 'em_atendimento', 'perdido'],
  compareceu: ['orcamento_enviado', 'perdido'],
  orcamento_enviado: ['fechado', 'perdido'],
  fechado: [],
  perdido: ['em_atendimento'],
}

export type Movimento =
  | { readonly ok: true; readonly etapa: Etapa; readonly motivoPerda?: MotivoPerda }
  | { readonly ok: false; readonly motivo: string }

export const moverEtapa = (de: Etapa, para: Etapa, motivoPerda?: MotivoPerda): Movimento => {
  if (de === para) return { ok: false, motivo: 'o lead já está nessa etapa' }
  if (!SEGUINTES[de].includes(para)) {
    return { ok: false, motivo: `não dá para ir de "${NOME_ETAPA[de]}" para "${NOME_ETAPA[para]}"` }
  }
  if (para === 'perdido') {
    if (motivoPerda === undefined) return { ok: false, motivo: 'informe o motivo da perda' }
    return { ok: true, etapa: para, motivoPerda }
  }
  return { ok: true, etapa: para }
}

/** Avança sozinho quando o fato acontece (mensagem respondida, avaliação marcada), sem regredir. */
export const avancarSePuder = (atual: Etapa, alvo: Etapa): Etapa =>
  ETAPAS.indexOf(alvo) > ETAPAS.indexOf(atual) && SEGUINTES[atual].includes(alvo) ? alvo : atual
