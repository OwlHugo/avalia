import { serveStatic } from '@hono/node-server/serve-static'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import { clinicas, leads } from '../banco/schema.ts'
import { blogPublico } from '../blog/blog.ts'
import type { Deps } from '../deps.ts'
import { rodarFila } from '../fila/trabalhos.ts'
import { acharOuCriarLead, receberMensagem } from '../leads/captacao.ts'
import { assinaturaValida, extrairMensagens, WebhookSchema } from '../whatsapp/whatsapp.ts'
import { rotasPainel } from './painel.ts'

/** Limite simples por IP para o formulário público (uma instância; com várias, ir para o Redis). */
const limitador = (porMinuto: number) => {
  const janelas = new Map<string, { inicio: number; total: number }>()
  return (chave: string, agora: number): boolean => {
    const j = janelas.get(chave)
    if (!j || agora - j.inicio > 60_000) {
      janelas.set(chave, { inicio: agora, total: 1 })
      return true
    }
    j.total++
    return j.total <= porMinuto
  }
}

const FormularioSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  telefone: z.string().trim().min(8).max(30),
  email: z.email().max(160).optional(),
  procedimento: z.string().trim().min(2).max(80).optional(),
  /** Campo escondido no HTML: humano não preenche, robô preenche. */
  site: z.string().max(500).optional(),
})

export const criarApp = (deps: Deps, pastaWeb?: string) => {
  const app = new Hono()
  app.use('*', secureHeaders())
  app.onError((erro, c) => {
    console.error(erro)
    return c.json({ erro: 'erro interno' }, 500)
  })

  app.get('/saude', (c) => c.json({ ok: true }))

  // Verificação do webhook: a Meta manda um GET com o token que você cadastrou no app.
  app.get('/webhook/whatsapp', (c) => {
    const ok =
      c.req.query('hub.mode') === 'subscribe' &&
      deps.tokenVerificacao !== undefined &&
      c.req.query('hub.verify_token') === deps.tokenVerificacao
    return ok ? c.text(c.req.query('hub.challenge') ?? '') : c.text('proibido', 403)
  })

  app.post('/webhook/whatsapp', async (c) => {
    const cru = await c.req.text()
    if (
      !deps.segredoWhatsApp ||
      !assinaturaValida(cru, c.req.header('x-hub-signature-256'), deps.segredoWhatsApp)
    ) {
      return c.text('assinatura inválida', 401)
    }
    const payload = WebhookSchema.safeParse(JSON.parse(cru))
    // Formato que não é mensagem de texto: responde 200 para a Meta não ficar reenviando.
    if (!payload.success) return c.text('ignorado')
    for (const msg of extrairMensagens(payload.data)) {
      const [clinica] = await deps.db
        .select()
        .from(clinicas)
        .where(eq(clinicas.whatsappNumeroId, msg.numeroId))
      if (clinica) await receberMensagem(deps, clinica.id, msg)
    }
    return c.text('ok')
  })

  const podeEnviar = limitador(5)
  app.use('/api/formulario/*', cors({ origin: '*', allowMethods: ['POST'] }))
  app.post('/api/formulario/:chave', async (c) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
    if (!podeEnviar(ip, deps.relogio().getTime())) return c.json({ erro: 'muitas tentativas' }, 429)
    const r = FormularioSchema.safeParse(await c.req.json().catch(() => undefined))
    if (!r.success) return c.json({ erro: 'dados inválidos', detalhes: r.error.issues }, 400)
    if (r.data.site) return c.json({ ok: true }, 201)
    const [clinica] = await deps.db
      .select()
      .from(clinicas)
      .where(eq(clinicas.chaveFormulario, c.req.param('chave')))
    if (!clinica) return c.json({ erro: 'formulário não encontrado' }, 404)
    const res = await deps.db.transaction(async (tx) => {
      const achado = await acharOuCriarLead(
        tx,
        {
          clinicaId: clinica.id,
          telefone: r.data.telefone,
          nome: r.data.nome,
          email: r.data.email,
          origem: 'site',
        },
        deps.relogio(),
      )
      if ('erro' in achado) return achado
      if (r.data.procedimento) {
        await tx
          .update(leads)
          .set({ qualificacao: { ...achado.lead.qualificacao, procedimento: r.data.procedimento } })
          .where(eq(leads.id, achado.lead.id))
      }
      return achado
    })
    if ('erro' in res) return c.json({ erro: 'telefone inválido' }, 422)
    return c.json({ ok: true }, 201)
  })

  app.get('/blog/:clinica', async (c) => {
    const html = await blogPublico(deps, c.req.param('clinica'))
    return html ? c.html(html) : c.notFound()
  })
  app.get('/blog/:clinica/:post', async (c) => {
    const html = await blogPublico(deps, c.req.param('clinica'), c.req.param('post'))
    return html ? c.html(html) : c.notFound()
  })

  app.route('/api/painel', rotasPainel(deps))

  if (deps.demo) app.route('/api/demo', rotasDemo(deps))

  if (pastaWeb) {
    app.use('/assets/*', async (c, next) => {
      await next()
      c.header('Cache-Control', 'public, max-age=31536000, immutable')
    })
    app.use('*', serveStatic({ root: pastaWeb }))
    // Rota do painel que não é arquivo: devolve o index (SPA).
    app.get('*', serveStatic({ root: pastaWeb, path: 'index.html' }))
  }

  return app
}

/**
 * Só na demo: simula o paciente mandando WhatsApp e roda a fila na hora, para dar para testar a
 * conversa inteira no navegador sem número da Meta nem chave de LLM.
 */
const rotasDemo = (deps: Deps) => {
  const app = new Hono()
  let seq = 0
  // A demo fica aberta na internet: cada mensagem roda a fila na hora, então limita por IP.
  const podeMandar = limitador(20)
  app.post('/whatsapp', async (c) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
    if (!podeMandar(ip, deps.relogio().getTime()))
      return c.json({ erro: 'muitas mensagens, espere um minuto' }, 429)
    const r = z
      .object({
        telefone: z.string().min(8).max(30),
        nome: z.string().max(80).optional(),
        texto: z.string().min(1).max(1000),
      })
      .safeParse(await c.req.json().catch(() => undefined))
    if (!r.success) return c.json({ erro: 'dados inválidos' }, 400)
    const [clinica] = await deps.db.select().from(clinicas).limit(1)
    if (!clinica) return c.json({ erro: 'sem clínica' }, 500)
    seq++
    const status = await receberMensagem(deps, clinica.id, {
      numeroId: clinica.whatsappNumeroId,
      idExterno: `demo.${Date.now()}.${seq}`,
      de: r.data.telefone,
      nome: r.data.nome,
      texto: r.data.texto,
      quando: deps.relogio(),
    })
    // Duas voltas: a primeira responde, a segunda envia o que a primeira gerou.
    await rodarFila(deps)
    await rodarFila(deps)
    return c.json({ status })
  })
  return app
}
