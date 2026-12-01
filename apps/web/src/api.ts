import type { EstadoPost, Etapa, MotivoPerda, Qualificacao, Responsavel } from '@avalia/dominio'

export interface Lead {
  id: string
  nome: string | null
  telefone: string
  email: string | null
  origem: 'whatsapp' | 'site' | 'meta_lead_ads' | 'indicacao'
  etapa: Etapa
  motivoPerda: MotivoPerda | null
  valorOrcamentoCentavos: number | null
  qualificacao: Qualificacao
  iaPausada: boolean
  alerta: string | null
  descadastrado: boolean
  ultimaMensagemEm: string | null
  criadoEm: string
}

export interface Mensagem {
  id: string
  autor: 'paciente' | 'ia' | 'equipe'
  texto: string
  detalhe: {
    transferencia?: string
    respostaBarrada?: string
    violacoes?: { regra: string; trecho: string }[]
    lembrete?: string
  } | null
  criadoEm: string
}

export interface Consulta {
  id: string
  leadId: string
  inicio: string
  fim: string
  status: 'agendada' | 'confirmada' | 'compareceu' | 'faltou' | 'cancelada'
}

export interface Horario {
  inicio: string
  texto: string
}

export interface Post {
  id: string
  slug: string
  titulo: string
  resumo: string
  corpo: string
  estado: EstadoPost
  geradoPorIa: boolean
  revisadoPor: string | null
  responsavel: Responsavel | null
  publicadoEm: string | null
}

export class ErroApi extends Error {
  readonly status: number
  readonly pendencias: readonly string[]
  constructor(status: number, corpo: { erro?: string; pendencias?: string[] }) {
    super(corpo.erro ?? `erro ${status}`)
    this.status = status
    this.pendencias = corpo.pendencias ?? []
  }
}

const CHAVE = 'avalia.token'
export const token = {
  ler: () => localStorage.getItem(CHAVE),
  gravar: (t: string) => localStorage.setItem(CHAVE, t),
  apagar: () => localStorage.removeItem(CHAVE),
}

export const api = async <T>(
  caminho: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> => {
  const r = await fetch(caminho, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${token.ler() ?? ''}`, 'content-type': 'application/json' },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  })
  const corpo = r.headers.get('content-type')?.includes('json') ? await r.json() : {}
  if (!r.ok) throw new ErroApi(r.status, corpo)
  return corpo as T
}

export const painel = <T>(caminho: string, init?: { method?: string; body?: unknown }) =>
  api<T>(`/api/painel${caminho}`, init)
