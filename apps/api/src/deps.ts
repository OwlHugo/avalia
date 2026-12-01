import type { Banco } from './banco/conexao.ts'
import type { Conversoes } from './conversao/meta.ts'
import type { Llm } from './llm/llm.ts'
import type { WhatsApp } from './whatsapp/whatsapp.ts'

/** Tudo que vem de fora entra por aqui; os testes trocam por versões falsas. */
export interface Deps {
  readonly db: Banco
  readonly llm: Llm
  readonly whatsapp: WhatsApp
  readonly conversoes: Conversoes
  readonly relogio: () => Date
  /** App secret da Meta. Sem ele o webhook recusa tudo (fora da demo). */
  readonly segredoWhatsApp: string | undefined
  readonly tokenVerificacao: string | undefined
  readonly demo: boolean
}

type Transacao = Parameters<Parameters<Banco['transaction']>[0]>[0]
export type Executor = Banco | Transacao
