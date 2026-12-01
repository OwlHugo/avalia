import { type Violacao, verificarTexto } from './conformidade.ts'

/**
 * Blog da clínica: a IA escreve o rascunho a partir de uma pauta, a equipe revisa e um médico
 * responsável assina. Publicar exige as três coisas e o texto limpo na conferência da
 * publicidade médica, porque a resolução do CFM pede identificação do médico (nome, CRM e RQE)
 * em conteúdo de especialidade.
 */
export const ESTADOS_POST = ['rascunho', 'em_revisao', 'publicado'] as const
export type EstadoPost = (typeof ESTADOS_POST)[number]

export interface Responsavel {
  readonly nome: string
  readonly crm: string
  readonly rqe: string
}

export interface Post {
  readonly titulo: string
  readonly resumo: string
  readonly corpo: string
  readonly estado: EstadoPost
  readonly revisadoPor?: string
  readonly responsavel?: Responsavel
}

export const CORPO_MINIMO = 600

export const gerarSlug = (titulo: string): string =>
  titulo
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')

export const minutosDeLeitura = (corpo: string): number =>
  Math.max(1, Math.round(corpo.split(/\s+/).filter(Boolean).length / 200))

export type ConferenciaPublicacao =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly pendencias: readonly string[]
      readonly violacoes: readonly Violacao[]
    }

export const conferirPublicacao = (post: Post): ConferenciaPublicacao => {
  const pendencias: string[] = []
  if (post.estado !== 'em_revisao') pendencias.push('o post precisa estar em revisão')
  if (!post.revisadoPor) pendencias.push('falta a revisão de alguém da equipe')
  if (!post.responsavel) pendencias.push('falta o médico responsável (nome, CRM e RQE)')
  if (post.corpo.trim().length < CORPO_MINIMO) {
    pendencias.push(`o texto tem menos de ${CORPO_MINIMO} caracteres`)
  }
  const violacoes = verificarTexto(`${post.titulo}\n${post.resumo}\n${post.corpo}`)
  if (violacoes.length > 0) pendencias.push('o texto fere a publicidade médica')
  return pendencias.length === 0 ? { ok: true } : { ok: false, pendencias, violacoes }
}

export interface PautaPost {
  readonly tema: string
  readonly publico: string
  readonly palavrasChave: readonly string[]
}

export const promptRascunho = (pauta: PautaPost, clinica: string): string =>
  [
    `Escreva um post educativo para o blog da ${clinica}, clínica de cirurgia plástica.`,
    `Tema: ${pauta.tema}. Público: ${pauta.publico}. Palavras-chave para SEO: ${pauta.palavrasChave.join(', ')}.`,
    'Estrutura: título de até 60 caracteres, resumo de 1 frase, corpo em markdown com subtítulos (##),',
    'entre 600 e 1200 palavras, explicando indicação, como é a recuperação e riscos de forma honesta.',
    'Proibido: prometer resultado, dizer que é sem risco, usar "melhor", "único", "milagroso",',
    'oferecer desconto ou sorteio, ou indicar o procedimento para o leitor. Termine convidando para',
    'uma avaliação, dizendo que só o cirurgião pode indicar o procedimento.',
    'Responda em JSON: {"titulo": string, "resumo": string, "corpo": string}.',
  ].join('\n')
