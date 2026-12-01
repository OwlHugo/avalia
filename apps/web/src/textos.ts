import { NOME_ETAPA, type Regra } from '@avalia/dominio'

export const ORIGEM: Record<string, string> = {
  whatsapp: 'WhatsApp',
  site: 'Site',
  meta_lead_ads: 'Anúncio Meta',
  indicacao: 'Indicação',
}

export const ALERTA: Record<string, string> = {
  urgencia: 'Possível urgência',
  pos_operatorio: 'Dúvida de pós-operatório',
  pedido_do_paciente: 'Pediu para falar com alguém',
  texto_reprovado: 'A IA ia ferir a regra de publicidade médica do CFM',
  valor_nao_autorizado: 'IA tentou falar preço de cirurgia',
  modelo_pediu: 'IA não soube responder',
  reclamacao: 'Reclamação',
}

/** Versão curta do alerta, para caber numa linha do cartão. */
export const ALERTA_CURTO: Record<string, string> = {
  urgencia: 'Possível urgência',
  pos_operatorio: 'Pós-operatório',
  pedido_do_paciente: 'Pediu uma pessoa',
  texto_reprovado: 'IA parou: regra do CFM',
  valor_nao_autorizado: 'IA parou: preço de cirurgia',
  modelo_pediu: 'IA não soube responder',
  reclamacao: 'Reclamação',
}

export const MOTIVO_PERDA: Record<string, string> = {
  sem_resposta: 'Parou de responder',
  preco: 'Preço',
  sem_indicacao_medica: 'Sem indicação médica',
  escolheu_outra_clinica: 'Escolheu outra clínica',
  adiou: 'Adiou',
  faltou_avaliacao: 'Faltou à avaliação',
}

export const PRAZO: Record<string, string> = {
  ate_3_meses: 'até 3 meses',
  de_3_a_6_meses: '3 a 6 meses',
  mais_de_6_meses: '+6 meses',
  so_pesquisando: 'pesquisando',
}

export const REGRA_CURTA: Record<Regra, string> = {
  promessa_de_resultado: 'promessa de resultado',
  superlativo: 'superlativo',
  sensacionalismo: 'sensacionalismo',
  mercantilizacao: 'sorteio ou brinde',
  conduta_medica: 'indicação médica',
}

export { NOME_ETAPA }
