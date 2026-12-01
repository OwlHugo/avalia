/**
 * Conferência de texto contra a publicidade médica (Resolução CFM nº 2.336/2023, em vigor desde
 * 11/03/2024). Vale para o que a IA responde no WhatsApp e para post do blog antes de publicar.
 *
 * A resolução liberou preço de consulta, antes e depois educativo e repost de elogio, mas continua
 * proibindo prometer resultado, autopromoção/superlativo, sensacionalismo e mercantilização
 * (sorteio, prêmio, venda casada). Além dela, a clínica não deixa a IA dar conduta médica: quem
 * indica procedimento é o cirurgião na avaliação.
 *
 * É uma checagem por padrões, de propósito conservadora: falso positivo vai para revisão humana,
 * que é barato; falso negativo vira processo no CRM.
 */
export const REGRAS = [
  'promessa_de_resultado',
  'superlativo',
  'sensacionalismo',
  'mercantilizacao',
  'conduta_medica',
] as const
export type Regra = (typeof REGRAS)[number]

export interface Violacao {
  readonly regra: Regra
  readonly trecho: string
}

export const EXPLICACAO: Readonly<Record<Regra, string>> = {
  promessa_de_resultado:
    'Promete ou garante resultado. Proibido pela Res. CFM 2.336/2023: resultado depende de cada paciente.',
  superlativo:
    'Autopromoção com superlativo ("o melhor", "o único", "número 1"). Proibido pela Res. CFM 2.336/2023.',
  sensacionalismo:
    'Linguagem sensacionalista ("milagroso", "revolucionário", "transformação incrível"). Proibido pela Res. CFM 2.336/2023.',
  mercantilizacao:
    'Sorteio, prêmio, brinde ou venda casada de procedimento. Proibido pela Res. CFM 2.336/2023.',
  conduta_medica:
    'Indica procedimento ou dá diagnóstico. Só o cirurgião faz isso, na avaliação presencial.',
}

const PADROES: ReadonlyArray<readonly [Regra, RegExp]> = [
  [
    'promessa_de_resultado',
    /\b(resultado|sucesso|exito)s? (e |esta |fica |sera )?garantid[oa]s?|\bgarant\w* (o |um |de )?(resultado|sucesso|exito)|\bsem (nenhum )?riscos?\b|\b100% (segur|garantid|natural)\w*|\bresultado (perfeito|imediato|definitivo)|\bsem cicatriz(es)?\b|\bnao (vai|tem como) dar errado/,
  ],
  [
    'superlativo',
    /\b(o|a) melhor(es)? (cirurgia|cirurgia[oa]|medic[oa]|clinica|profissional|equipe)\b|\b(o|a) unic[oa] (capaz|profissional|clinica|cirurgia[oa])|\bnumero (1|um)\b|\breferencia (nacional|mundial|no brasil)/,
  ],
  [
    'sensacionalismo',
    /\bmilagr\w*|\brevolucionari\w*|\btransformacao (incrivel|radical|total)|\bcorpo dos sonhos|\bvoce nao vai se reconhecer|\brejuvenes\w* \d+ anos/,
  ],
  [
    'mercantilizacao',
    /\bsorteio|\bsorteamos|\bbrinde|\bpremi(o|acao)\b|\bganhe (um|uma) (cirurgia|procedimento|lipo|harmonizacao)|\bpague \w+ (e )?(leve|ganhe)|\bcombo de (cirurgias|procedimentos)|\bpromocao relampago/,
  ],
  [
    'conduta_medica',
    /\bvoce (precisa|deve) (fazer|operar)|\bvoce tem indicacao|\bo (ideal|indicado) (pra|para) voce (e|seria)|\b(indico|recomendo) (a|o|uma|um) (cirurgia|procedimento|lipo|abdominoplastia|mamoplastia|rinoplastia|protese)|\bisso (e|parece) (normal|infeccao|inflamacao)\b/,
  ],
]

const normalizar = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export const verificarTexto = (texto: string): Violacao[] => {
  const limpo = normalizar(texto)
  const violacoes: Violacao[] = []
  for (const [regra, padrao] of PADROES) {
    const achado = limpo.match(padrao)
    if (achado) violacoes.push({ regra, trecho: achado[0] })
  }
  return violacoes
}
