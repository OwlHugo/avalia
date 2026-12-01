import { serve } from '@hono/node-server'
import { abrirBanco, zerarBanco } from './banco/conexao.ts'
import { lerConfig } from './config.ts'
import { conversoesFalsas, conversoesMeta } from './conversao/meta.ts'
import { semearDemo, TOKEN_DEMO } from './demo.ts'
import type { Deps } from './deps.ts'
import { rodarFila } from './fila/trabalhos.ts'
import { criarApp } from './http/app.ts'
import { llmDemo } from './llm/demo.ts'
import { llmHttp } from './llm/llm.ts'
import { whatsappCloud, whatsappFalso } from './whatsapp/whatsapp.ts'

const config = lerConfig(process.env)
const demo = config.AVALIA_DEMO === '1'
const db = await abrirBanco({ url: config.DATABASE_URL, pasta: config.DADOS_DIR })

const llm =
  config.LLM_URL && config.LLM_MODELO
    ? llmHttp({ url: config.LLM_URL, modelo: config.LLM_MODELO, chave: config.LLM_CHAVE })
    : demo
      ? llmDemo()
      : undefined
if (!llm) throw new Error('Configure LLM_URL e LLM_MODELO (ou rode com AVALIA_DEMO=1).')

const whatsapp = config.WHATSAPP_TOKEN
  ? whatsappCloud({ token: config.WHATSAPP_TOKEN, versao: config.GRAPH_VERSAO })
  : whatsappFalso().canal
const conversoes =
  config.META_PIXEL_ID && config.META_TOKEN_CAPI
    ? conversoesMeta({
        pixelId: config.META_PIXEL_ID,
        token: config.META_TOKEN_CAPI,
        versao: config.GRAPH_VERSAO,
      })
    : conversoesFalsas().canal

const deps: Deps = {
  db,
  llm,
  whatsapp,
  conversoes,
  relogio: () => new Date(),
  segredoWhatsApp: config.WHATSAPP_SEGREDO_APP,
  tokenVerificacao: config.WHATSAPP_TOKEN_VERIFICACAO,
  demo,
}

if (demo) {
  // A demo é pública: cada reinício volta ao estado inicial.
  await zerarBanco(db)
  await semearDemo(deps)
  console.log(`Demo: painel com o token "${TOKEN_DEMO}", blog em /blog/clinica-exemplo`)
}

// Fila: confere a cada 2 segundos. Uma instância só; com várias, trocar por SELECT ... FOR UPDATE SKIP LOCKED.
let rodando = false
setInterval(() => {
  if (rodando) return
  rodando = true
  rodarFila(deps)
    .catch((e: unknown) => console.error('fila', e))
    .finally(() => {
      rodando = false
    })
}, 2000)

serve({ fetch: criarApp(deps, config.WEB_DIR).fetch, port: config.PORTA }, (info) => {
  console.log(`Avalia API em http://localhost:${info.port}`)
})
