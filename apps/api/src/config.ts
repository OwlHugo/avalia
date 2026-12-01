import { z } from 'zod'

const vazioViraIndefinido = (v: unknown) => (v === '' ? undefined : v)
const opcional = z.preprocess(vazioViraIndefinido, z.string().optional())

const Esquema = z.object({
  PORTA: z.coerce.number().int().default(8787),
  /** Postgres de produção. Sem ele, usa PGlite (em DADOS_DIR, ou em memória). */
  DATABASE_URL: opcional,
  /** Pasta do PGlite. Sem ela, o banco fica em memória (some ao reiniciar). */
  DADOS_DIR: opcional,
  /** Liga a clínica de exemplo, o simulador de WhatsApp e os adaptadores falsos. */
  AVALIA_DEMO: z.preprocess(vazioViraIndefinido, z.enum(['1', '0']).default('0')),
  /** Qualquer API compatível com OpenAI: Ollama local, OpenAI, DeepSeek, Groq. */
  LLM_URL: opcional,
  LLM_MODELO: opcional,
  LLM_CHAVE: opcional,
  WHATSAPP_TOKEN: opcional,
  /** App secret da Meta: assina o corpo de cada webhook (X-Hub-Signature-256). */
  WHATSAPP_SEGREDO_APP: opcional,
  /** Token que a Meta manda no GET de verificação do webhook. */
  WHATSAPP_TOKEN_VERIFICACAO: opcional,
  META_PIXEL_ID: opcional,
  META_TOKEN_CAPI: opcional,
  GRAPH_VERSAO: z.string().default('v23.0'),
  /** Pasta com o build do painel. Em produção a própria API serve o front. */
  WEB_DIR: opcional,
})

export type Config = z.infer<typeof Esquema>

export const lerConfig = (ambiente: NodeJS.ProcessEnv): Config => Esquema.parse(ambiente)
