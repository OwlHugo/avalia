import {
  descreverHorario,
  ETAPAS,
  type Etapa,
  horariosLivres,
  MOTIVOS_PERDA,
} from '@avalia/dominio'
import { and, asc, count, desc, eq, gte } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { agendarAvaliacao, mudarStatusConsulta } from '../agenda/agenda.ts'
import { historicoDoLead, ocupadosDaClinica, registrarSaida } from '../atendimento/responder.ts'
import { clinicas, consultas, leads, STATUS_CONSULTA, tarefas } from '../banco/schema.ts'
import {
  criarRascunhoComIa,
  despublicar,
  editarPost,
  enviarParaRevisao,
  listarPosts,
  publicar,
} from '../blog/blog.ts'
import { sha256 } from '../conversao/meta.ts'
import type { Deps } from '../deps.ts'
import { moverLead } from '../leads/etapas.ts'

type Variaveis = { Variables: { clinica: typeof clinicas.$inferSelect } }

const json = async <T>(req: Request, schema: z.ZodType<T>) =>
  schema.safeParse(await req.json().catch(() => undefined))

/** Painel da clínica. Token por clínica no cabeçalho Authorization; guardado só o hash. */
export const rotasPainel = (deps: Deps) => {
  const app = new Hono<Variaveis>()

  app.use('*', async (c, next) => {
    const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '')
    if (!token) return c.json({ erro: 'sem token' }, 401)
    const [clinica] = await deps.db
      .select()
      .from(clinicas)
      .where(eq(clinicas.tokenPainelHash, sha256(token)))
    if (!clinica) return c.json({ erro: 'token inválido' }, 401)
    c.set('clinica', clinica)
    return next()
  })

  app.get('/clinica', (c) => {
    const { perfil, regrasAgenda, slug } = c.get('clinica')
    return c.json({ perfil, regrasAgenda, slug })
  })

  app.get('/resumo', async (c) => {
    const id = c.get('clinica').id
    const porEtapa = await deps.db
      .select({ etapa: leads.etapa, total: count() })
      .from(leads)
      .where(eq(leads.clinicaId, id))
      .groupBy(leads.etapa)
    const falhas = await deps.db
      .select({ total: count() })
      .from(tarefas)
      .where(and(eq(tarefas.clinicaId, id), eq(tarefas.status, 'falhou')))
    const total = Object.fromEntries(ETAPAS.map((e) => [e, 0])) as Record<Etapa, number>
    for (const l of porEtapa) total[l.etapa] = l.total
    return c.json({ porEtapa: total, tarefasComFalha: falhas[0]?.total ?? 0 })
  })

  app.get('/leads', async (c) => {
    const lista = await deps.db
      .select()
      .from(leads)
      .where(eq(leads.clinicaId, c.get('clinica').id))
      .orderBy(desc(leads.ultimaMensagemEm), desc(leads.criadoEm))
    return c.json(lista)
  })

  app.get('/leads/:id', async (c) => {
    const id = c.get('clinica').id
    const [lead] = await deps.db
      .select()
      .from(leads)
      .where(and(eq(leads.id, c.req.param('id')), eq(leads.clinicaId, id)))
    if (!lead) return c.json({ erro: 'lead não encontrado' }, 404)
    const [mensagens, agenda] = await Promise.all([
      historicoDoLead(deps.db, lead.id),
      deps.db
        .select()
        .from(consultas)
        .where(eq(consultas.leadId, lead.id))
        .orderBy(asc(consultas.inicio)),
    ])
    return c.json({ lead, mensagens, consultas: agenda })
  })

  const leadDaClinica = async (clinicaId: string, leadId: string) =>
    (
      await deps.db
        .select()
        .from(leads)
        .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)))
    )[0]

  app.post('/leads/:id/etapa', async (c) => {
    const r = await json(
      c.req.raw,
      z.object({
        para: z.enum(ETAPAS),
        motivoPerda: z.enum(MOTIVOS_PERDA).optional(),
        valorCentavos: z.number().int().positive().max(100_000_000).optional(),
      }),
    )
    if (!r.success) return c.json({ erro: 'dados inválidos', detalhes: r.error.issues }, 400)
    const lead = await leadDaClinica(c.get('clinica').id, c.req.param('id'))
    if (!lead) return c.json({ erro: 'lead não encontrado' }, 404)
    if (r.data.para === 'orcamento_enviado' && r.data.valorCentavos === undefined) {
      return c.json({ erro: 'informe o valor do orçamento' }, 422)
    }
    const resultado = await deps.db.transaction(async (tx) => {
      if (r.data.valorCentavos !== undefined) {
        await tx
          .update(leads)
          .set({ valorOrcamentoCentavos: r.data.valorCentavos })
          .where(eq(leads.id, lead.id))
      }
      return moverLead(
        tx,
        { ...lead, valorOrcamentoCentavos: r.data.valorCentavos ?? lead.valorOrcamentoCentavos },
        r.data.para,
        deps.relogio(),
        r.data.motivoPerda,
      )
    })
    return resultado.ok ? c.json({ ok: true }) : c.json({ erro: resultado.motivo }, 422)
  })

  app.post('/leads/:id/mensagens', async (c) => {
    const r = await json(c.req.raw, z.object({ texto: z.string().trim().min(1).max(2000) }))
    if (!r.success) return c.json({ erro: 'texto inválido' }, 400)
    const lead = await leadDaClinica(c.get('clinica').id, c.req.param('id'))
    if (!lead) return c.json({ erro: 'lead não encontrado' }, 404)
    if (lead.descadastrado)
      return c.json({ erro: 'o paciente pediu para não receber mensagens' }, 422)
    // Equipe falou: a IA sai da conversa até alguém religar.
    await deps.db.transaction(async (tx) => {
      await tx.update(leads).set({ iaPausada: true, alerta: null }).where(eq(leads.id, lead.id))
      await registrarSaida(tx, lead, 'equipe', r.data.texto, deps.relogio())
    })
    return c.json({ ok: true }, 201)
  })

  app.post('/leads/:id/ia', async (c) => {
    const r = await json(c.req.raw, z.object({ ligada: z.boolean() }))
    if (!r.success) return c.json({ erro: 'dados inválidos' }, 400)
    const lead = await leadDaClinica(c.get('clinica').id, c.req.param('id'))
    if (!lead) return c.json({ erro: 'lead não encontrado' }, 404)
    await deps.db
      .update(leads)
      .set({ iaPausada: !r.data.ligada, ...(r.data.ligada ? { alerta: null } : {}) })
      .where(eq(leads.id, lead.id))
    return c.json({ ok: true })
  })

  app.get('/horarios', async (c) => {
    const clinica = c.get('clinica')
    const agora = deps.relogio()
    const livres = horariosLivres(
      clinica.regrasAgenda,
      await ocupadosDaClinica(deps.db, clinica.id, agora),
      agora,
      14,
    )
    return c.json(
      livres.map((h) => ({
        inicio: h.toISOString(),
        texto: descreverHorario(h, clinica.regrasAgenda.fusoMin),
      })),
    )
  })

  app.get('/consultas', async (c) => {
    const lista = await deps.db
      .select({ consulta: consultas, nome: leads.nome, telefone: leads.telefone })
      .from(consultas)
      .innerJoin(leads, eq(leads.id, consultas.leadId))
      .where(and(eq(consultas.clinicaId, c.get('clinica').id), gte(consultas.fim, deps.relogio())))
      .orderBy(asc(consultas.inicio))
    return c.json(lista)
  })

  app.post('/leads/:id/consultas', async (c) => {
    const r = await json(c.req.raw, z.object({ inicio: z.iso.datetime({ offset: true }) }))
    if (!r.success) return c.json({ erro: 'horário inválido' }, 400)
    const res = await agendarAvaliacao(
      deps,
      c.get('clinica').id,
      c.req.param('id'),
      new Date(r.data.inicio),
    )
    if (res.ok) return c.json(res, 201)
    return c.json({ erro: res.motivo }, res.motivo === 'lead_nao_encontrado' ? 404 : 409)
  })

  app.post('/consultas/:id/status', async (c) => {
    const r = await json(c.req.raw, z.object({ status: z.enum(STATUS_CONSULTA) }))
    if (!r.success) return c.json({ erro: 'status inválido' }, 400)
    const ok = await mudarStatusConsulta(
      deps,
      c.get('clinica').id,
      c.req.param('id'),
      r.data.status,
    )
    return ok ? c.json({ ok: true }) : c.json({ erro: 'consulta não encontrada' }, 404)
  })

  // ---------- Blog ----------
  app.get('/posts', async (c) => c.json(await listarPosts(deps, c.get('clinica').id)))

  app.post('/posts/rascunho', async (c) => {
    const r = await json(
      c.req.raw,
      z.object({
        tema: z.string().trim().min(3).max(120),
        publico: z.string().trim().min(3).max(120),
        palavrasChave: z.array(z.string().trim().min(2).max(40)).max(8),
      }),
    )
    if (!r.success) return c.json({ erro: 'pauta inválida' }, 400)
    return c.json(await criarRascunhoComIa(deps, c.get('clinica').id, r.data), 201)
  })

  app.put('/posts/:id', async (c) => {
    const r = await json(
      c.req.raw,
      z.object({
        titulo: z.string().trim().min(5).max(120),
        resumo: z.string().trim().min(5).max(300),
        corpo: z.string().trim().min(1).max(40_000),
      }),
    )
    if (!r.success) return c.json({ erro: 'post inválido' }, 400)
    const post = await editarPost(deps, c.get('clinica').id, c.req.param('id'), r.data)
    return post ? c.json(post) : c.json({ erro: 'post não encontrado ou já publicado' }, 404)
  })

  app.post('/posts/:id/revisao', async (c) => {
    const r = await json(c.req.raw, z.object({ revisadoPor: z.string().trim().min(2).max(80) }))
    if (!r.success) return c.json({ erro: 'informe quem revisou' }, 400)
    const post = await enviarParaRevisao(
      deps,
      c.get('clinica').id,
      c.req.param('id'),
      r.data.revisadoPor,
    )
    return post ? c.json(post) : c.json({ erro: 'post não encontrado ou já publicado' }, 404)
  })

  app.post('/posts/:id/publicar', async (c) => {
    const r = await json(
      c.req.raw,
      z.object({
        nome: z.string().trim().min(3),
        crm: z.string().trim().min(3),
        rqe: z.string().trim().min(1),
      }),
    )
    if (!r.success) return c.json({ erro: 'informe nome, CRM e RQE do médico responsável' }, 400)
    const res = await publicar(deps, c.get('clinica').id, c.req.param('id'), r.data)
    if (res === undefined) return c.json({ erro: 'post não encontrado' }, 404)
    return res.ok ? c.json(res.post) : c.json(res, 422)
  })

  app.post('/posts/:id/despublicar', async (c) => {
    const post = await despublicar(deps, c.get('clinica').id, c.req.param('id'))
    return post ? c.json(post) : c.json({ erro: 'post não encontrado ou não publicado' }, 404)
  })

  return app
}
