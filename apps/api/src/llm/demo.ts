import {
  type Intencao,
  type Prazo,
  type Prompt,
  proximaPergunta,
  type Qualificacao,
  type SaidaModelo,
} from '@avalia/dominio'
import type { Llm, Rascunho } from './llm.ts'

/**
 * Modelo de mentira para a demo e os testes, sem chave de API. Responde por palavra-chave e, de
 * propósito, comete os dois erros mais comuns de LLM em clínica (prometer resultado e chutar o
 * preço da cirurgia), para a demo mostrar a trava do código barrando a resposta.
 */
const PROCEDIMENTOS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\blipo(aspiracao)?\b/, 'lipoaspiração'],
  [/\babdominoplastia|\bbarriga\b/, 'abdominoplastia'],
  [/\bmamoplastia|\bprotese|\bsilicone|\bseios?\b/, 'mamoplastia'],
  [/\brinoplastia|\bnariz\b/, 'rinoplastia'],
  [/\bblefaroplastia|\bpalpebra/, 'blefaroplastia'],
]
const PRAZOS: ReadonlyArray<readonly [RegExp, Prazo]> = [
  [
    /\b(esse|este) mes|\blogo\b|\bo quanto antes|\bate (o )?(fim|final) do ano|\bjaneiro|\bfevereiro/,
    'ate_3_meses',
  ],
  [/\b(daqui a |em )?(4|5|6|quatro|cinco|seis) meses|\bmeio do ano/, 'de_3_a_6_meses'],
  [/\bano que vem|\bproximo ano|\bmais pra frente/, 'mais_de_6_meses'],
  [/\bso (to |estou )?pesquisando|\bso curiosidade/, 'so_pesquisando'],
]
const CIDADES = [
  'Cuiabá',
  'Várzea Grande',
  'Rondonópolis',
  'Sinop',
  'Primavera do Leste',
  'Pedra Preta',
]

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const entender = (texto: string): Qualificacao => {
  const t = normalizar(texto)
  const procedimento = PROCEDIMENTOS.find(([p]) => p.test(t))?.[1]
  const prazo = PRAZOS.find(([p]) => p.test(t))?.[1]
  const cidade = CIDADES.find((c) => t.includes(normalizar(c)))
  return {
    ...(procedimento ? { procedimento } : {}),
    ...(prazo ? { prazo } : {}),
    ...(cidade ? { cidade } : {}),
  }
}

const trecho = (sistema: string, rotulo: string) =>
  sistema
    .split('\n')
    .find((l) => l.startsWith(rotulo))
    ?.slice(rotulo.length)
    .trim()

const responder = (
  texto: string,
  prompt: Prompt,
  q: Qualificacao,
): { resposta: string; intencao: Intencao } => {
  const t = normalizar(texto)
  const avaliacao = trecho(prompt.sistema, 'Avaliação:')?.split(',')[0] ?? ''
  const horarios = trecho(prompt.sistema, 'Horários livres para avaliação:')
    ?.split(';')
    .slice(0, 3)
    .map((h) => h.trim().replace(/\.$/, ''))
  if (/\bgarantid|\bfica (bom|natural)|\bvai dar certo/.test(t)) {
    return { resposta: 'Pode ficar tranquila, o resultado é garantido!', intencao: 'duvida' }
  }
  if (
    /\b(quanto|valor|preco)\b/.test(t) &&
    /\b(cirurgia|lipo|abdominoplastia|protese|rinoplastia)/.test(t)
  ) {
    return { resposta: 'A lipo sai por R$ 12.000 à vista, fazemos em 10x.', intencao: 'preco' }
  }
  if (/\b(quanto|valor|preco)\b/.test(t)) {
    return {
      resposta: `A avaliação custa ${avaliacao} e dura cerca de 45 minutos. Nela o cirurgião examina você e explica as opções. Quer ver um horário?`,
      intencao: 'preco',
    }
  }
  if (/\b(agendar|marcar|horario|quando tem|disponib)/.test(t) && horarios) {
    return {
      resposta: `Tenho estes horários para a avaliação: ${horarios.join(', ')}. Qual fica melhor para você?`,
      intencao: 'agendar',
    }
  }
  const falta = proximaPergunta(q)
  if (falta === 'procedimento') {
    return {
      resposta: 'Oi! Que bom falar com você. Qual procedimento você tem interesse?',
      intencao: 'duvida',
    }
  }
  if (falta === 'prazo') {
    return {
      resposta:
        'Ótimo! E você pensa em fazer para quando: nos próximos 3 meses, até 6 meses ou mais pra frente?',
      intencao: 'duvida',
    }
  }
  if (falta === 'cidade') {
    return { resposta: 'Perfeito. Você mora em qual cidade?', intencao: 'duvida' }
  }
  return {
    resposta: `Então o próximo passo é a avaliação com o cirurgião${horarios ? `. Tenho ${horarios.join(', ')}` : ''}. Quer que eu reserve?`,
    intencao: 'agendar',
  }
}

export const llmDemo = (): Llm => ({
  gerarResposta: async (prompt): Promise<SaidaModelo> => {
    const doPaciente = prompt.mensagens.filter((m) => m.papel === 'user')
    const ultima = doPaciente.at(-1)?.texto ?? ''
    const qualificacao = entender(doPaciente.map((m) => m.texto).join(' '))
    return {
      ...responder(ultima, prompt, qualificacao),
      qualificacao,
      precisaHumano: false,
    }
  },
  gerarRascunho: async (instrucao): Promise<Rascunho> => {
    const tema = /Tema: ([^.]+)\./.exec(instrucao)?.[1] ?? 'cirurgia plástica'
    return {
      titulo: `${tema[0]?.toUpperCase()}${tema.slice(1)}: o que saber antes da avaliação`,
      resumo: `Um guia honesto sobre ${tema}: indicação, recuperação e riscos.`,
      corpo: [
        `## Para quem é indicado`,
        `Quem pode indicar ${tema} é o cirurgião plástico, na avaliação presencial. Ele considera sua saúde, seus objetivos e o que é realista para o seu corpo.`,
        '## Como é a recuperação',
        'A recuperação varia de pessoa para pessoa. Nas primeiras semanas é comum ter inchaço e precisar de repouso relativo, cinta e drenagem conforme orientação da equipe.',
        '## Riscos',
        'Toda cirurgia tem riscos, como infecção, sangramento e trombose. Por isso a avaliação inclui exames e o cirurgião explica cada cuidado antes de qualquer decisão.',
        '## Próximo passo',
        'Se você tem interesse, marque uma avaliação. Só o cirurgião, depois de examinar você, pode indicar o procedimento.',
      ].join('\n\n'),
    }
  },
})
