import {
  conferirPublicacao,
  gerarSlug,
  minutosDeLeitura,
  type PautaPost,
  promptRascunho,
  type Responsavel,
} from '@avalia/dominio'
import { and, desc, eq } from 'drizzle-orm'
import { clinicas, posts } from '../banco/schema.ts'
import type { Deps } from '../deps.ts'

type PostLinha = typeof posts.$inferSelect

const slugLivre = async (deps: Deps, clinicaId: string, titulo: string): Promise<string> => {
  const base = gerarSlug(titulo) || 'post'
  const existentes = new Set(
    (
      await deps.db.select({ slug: posts.slug }).from(posts).where(eq(posts.clinicaId, clinicaId))
    ).map((p) => p.slug),
  )
  let slug = base
  for (let n = 2; existentes.has(slug); n++) slug = `${base}-${n}`
  return slug
}

export const criarRascunhoComIa = async (
  deps: Deps,
  clinicaId: string,
  pauta: PautaPost,
): Promise<PostLinha> => {
  const [clinica] = await deps.db.select().from(clinicas).where(eq(clinicas.id, clinicaId))
  if (!clinica) throw new Error('clínica não existe')
  const r = await deps.llm.gerarRascunho(promptRascunho(pauta, clinica.perfil.nome))
  const [post] = await deps.db
    .insert(posts)
    .values({
      clinicaId,
      slug: await slugLivre(deps, clinicaId, r.titulo),
      titulo: r.titulo,
      resumo: r.resumo,
      corpo: r.corpo,
      geradoPorIa: true,
    })
    .returning()
  if (!post) throw new Error('post não gravado')
  return post
}

const doPost = async (deps: Deps, clinicaId: string, id: string) =>
  (
    await deps.db
      .select()
      .from(posts)
      .where(and(eq(posts.id, id), eq(posts.clinicaId, clinicaId)))
  )[0]

export const editarPost = async (
  deps: Deps,
  clinicaId: string,
  id: string,
  dados: { titulo: string; resumo: string; corpo: string },
): Promise<PostLinha | undefined> => {
  const post = await doPost(deps, clinicaId, id)
  if (!post || post.estado === 'publicado') return undefined
  // Editou depois de revisado: precisa de nova revisão.
  const [novo] = await deps.db
    .update(posts)
    .set({ ...dados, estado: 'rascunho', revisadoPor: null })
    .where(eq(posts.id, id))
    .returning()
  return novo
}

export const enviarParaRevisao = async (
  deps: Deps,
  clinicaId: string,
  id: string,
  revisadoPor: string,
): Promise<PostLinha | undefined> => {
  const post = await doPost(deps, clinicaId, id)
  if (!post || post.estado === 'publicado') return undefined
  const [novo] = await deps.db
    .update(posts)
    .set({ estado: 'em_revisao', revisadoPor })
    .where(eq(posts.id, id))
    .returning()
  return novo
}

/** Tira do ar para corrigir: volta a rascunho e precisa de nova revisão antes de publicar de novo. */
export const despublicar = async (
  deps: Deps,
  clinicaId: string,
  id: string,
): Promise<PostLinha | undefined> => {
  const post = await doPost(deps, clinicaId, id)
  if (post?.estado !== 'publicado') return undefined
  const [novo] = await deps.db
    .update(posts)
    .set({ estado: 'rascunho', revisadoPor: null, publicadoEm: null })
    .where(eq(posts.id, id))
    .returning()
  return novo
}

export type ResultadoPublicacao =
  | { ok: true; post: PostLinha }
  | { ok: false; pendencias: readonly string[]; violacoes: readonly unknown[] }

export const publicar = async (
  deps: Deps,
  clinicaId: string,
  id: string,
  responsavel: Responsavel,
): Promise<ResultadoPublicacao | undefined> => {
  const post = await doPost(deps, clinicaId, id)
  if (!post) return undefined
  const conferencia = conferirPublicacao({
    titulo: post.titulo,
    resumo: post.resumo,
    corpo: post.corpo,
    estado: post.estado,
    responsavel,
    ...(post.revisadoPor ? { revisadoPor: post.revisadoPor } : {}),
  })
  if (!conferencia.ok) return conferencia
  const [novo] = await deps.db
    .update(posts)
    .set({ estado: 'publicado', responsavel, publicadoEm: deps.relogio() })
    .where(eq(posts.id, id))
    .returning()
  if (!novo) throw new Error('post sumiu')
  return { ok: true, post: novo }
}

export const listarPosts = (deps: Deps, clinicaId: string) =>
  deps.db.select().from(posts).where(eq(posts.clinicaId, clinicaId)).orderBy(desc(posts.criadoEm))

// ---------- Blog público (HTML no servidor: o Google lê sem rodar JavaScript) ----------

const esc = (t: string) =>
  t.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )

/** Markdown mínimo que a IA produz: subtítulo (##), parágrafo e negrito. */
const markdownParaHtml = (md: string): string =>
  md
    .split(/\n{2,}/)
    .map((bloco) => {
      const b = bloco.trim()
      const forte = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      if (b.startsWith('## ')) return `<h2>${forte(b.slice(3))}</h2>`
      if (b.startsWith('- ')) {
        return `<ul>${b
          .split('\n')
          .map((l) => `<li>${forte(l.replace(/^- /, ''))}</li>`)
          .join('')}</ul>`
      }
      return b ? `<p>${forte(b)}</p>` : ''
    })
    .join('\n')

const pagina = (titulo: string, descricao: string, corpo: string) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title><meta name="description" content="${esc(descricao)}">
<style>body{font:17px/1.7 system-ui,sans-serif;color:#1d1d24;max-width:680px;margin:0 auto;padding:48px 20px}
a{color:#5b4bd6}h1{font-size:34px;line-height:1.2;margin:0 0 8px}h2{margin-top:36px;font-size:22px}
.meta{color:#6b6b78;font-size:14px}.post{padding:20px 0;border-bottom:1px solid #eee}
.resp{margin-top:48px;padding:16px;border-radius:10px;background:#f6f5fb;font-size:14px;color:#44444f}</style>
</head><body>${corpo}</body></html>`

export const blogPublico = async (
  deps: Deps,
  slugClinica: string,
  slugPost?: string,
): Promise<string | undefined> => {
  const [clinica] = await deps.db.select().from(clinicas).where(eq(clinicas.slug, slugClinica))
  if (!clinica) return undefined
  const publicados = (await listarPosts(deps, clinica.id)).filter((p) => p.estado === 'publicado')
  const nome = clinica.perfil.nome
  if (slugPost === undefined) {
    const itens = publicados
      .map(
        (p) =>
          `<div class="post"><a href="/blog/${esc(clinica.slug)}/${esc(p.slug)}"><strong>${esc(p.titulo)}</strong></a><div>${esc(p.resumo)}</div><div class="meta">${minutosDeLeitura(p.corpo)} min de leitura</div></div>`,
      )
      .join('')
    return pagina(
      `Blog | ${nome}`,
      `Conteúdo educativo da ${nome}`,
      `<h1>Blog da ${esc(nome)}</h1>${itens || '<p>Nenhum post ainda.</p>'}`,
    )
  }
  const post = publicados.find((p) => p.slug === slugPost)
  if (!post?.responsavel) return undefined
  const r = post.responsavel
  return pagina(
    `${post.titulo} | ${nome}`,
    post.resumo,
    `<p class="meta"><a href="/blog/${esc(clinica.slug)}">${esc(nome)}</a></p><h1>${esc(post.titulo)}</h1>
<p class="meta">${minutosDeLeitura(post.corpo)} min de leitura</p>${markdownParaHtml(post.corpo)}
<div class="resp">Médico responsável: ${esc(r.nome)}, CRM ${esc(r.crm)}, RQE ${esc(r.rqe)}. Conteúdo educativo, não substitui a avaliação presencial.</div>`,
  )
}
