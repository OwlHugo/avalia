import {
  INTENCOES,
  PRAZOS,
  type Prompt,
  type Qualificacao,
  type SaidaModelo,
} from '@avalia/dominio'
import { z } from 'zod'

/**
 * Borda com o modelo: o que volta do LLM é tratado como entrada não confiável e passa pelo zod
 * antes de chegar no domínio. JSON quebrado ou campo inventado vira erro, a fila tenta de novo.
 */
const QualificacaoSchema = z.object({
  procedimento: z.string().min(2).max(80).optional(),
  cidade: z.string().min(2).max(80).optional(),
  prazo: z.enum(PRAZOS).optional(),
  jaConsultou: z.boolean().optional(),
})

const SaidaSchema = z.object({
  resposta: z.string().min(1).max(1200),
  intencao: z.enum(INTENCOES),
  qualificacao: QualificacaoSchema.default({}),
  precisaHumano: z.boolean().default(false),
})

const RascunhoSchema = z.object({
  titulo: z.string().min(10).max(120),
  resumo: z.string().min(10).max(300),
  corpo: z.string().min(200),
})
export type Rascunho = z.infer<typeof RascunhoSchema>

export interface Llm {
  readonly gerarResposta: (prompt: Prompt) => Promise<SaidaModelo>
  readonly gerarRascunho: (instrucao: string) => Promise<Rascunho>
}

interface OpcoesHttp {
  readonly url: string
  readonly modelo: string
  readonly chave: string | undefined
  readonly fetch?: typeof fetch
}

const RespostaChat = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
})

/** Cliente para qualquer endpoint `/chat/completions` compatível com OpenAI. */
export const llmHttp = (op: OpcoesHttp): Llm => {
  const chamar = async (
    mensagens: readonly { role: string; content: string }[],
  ): Promise<unknown> => {
    const resposta = await (op.fetch ?? fetch)(`${op.url.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(op.chave ? { authorization: `Bearer ${op.chave}` } : {}),
      },
      body: JSON.stringify({
        model: op.modelo,
        messages: mensagens,
        temperature: 0.3,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!resposta.ok) throw new Error(`LLM respondeu ${resposta.status}`)
    const corpo = RespostaChat.parse(await resposta.json())
    const conteudo = corpo.choices[0]?.message.content ?? ''
    return JSON.parse(conteudo.replace(/^```(json)?\s*|\s*```$/g, ''))
  }
  return {
    gerarResposta: async (prompt) => {
      const bruto = await chamar([
        { role: 'system', content: prompt.sistema },
        ...prompt.mensagens.map((m) => ({ role: m.papel, content: m.texto })),
      ])
      return lerSaidaModelo(bruto)
    },
    gerarRascunho: async (instrucao) =>
      RascunhoSchema.parse(await chamar([{ role: 'user', content: instrucao }])),
  }
}

/** zod devolve `campo?: T | undefined`; o domínio quer o campo ausente, não `undefined`. */
const semVazios = (q: z.infer<typeof QualificacaoSchema>): Qualificacao => ({
  ...(q.procedimento === undefined ? {} : { procedimento: q.procedimento }),
  ...(q.cidade === undefined ? {} : { cidade: q.cidade }),
  ...(q.prazo === undefined ? {} : { prazo: q.prazo }),
  ...(q.jaConsultou === undefined ? {} : { jaConsultou: q.jaConsultou }),
})

export const lerSaidaModelo = (bruto: unknown): SaidaModelo => {
  const s = SaidaSchema.parse(bruto)
  return { ...s, qualificacao: semVazios(s.qualificacao) }
}
