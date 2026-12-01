import { type Violacao, verificarTexto } from './conformidade.ts'
import { proximaPergunta, type Qualificacao } from './qualificacao.ts'

/**
 * Atendimento do WhatsApp por IA, com a IA presa por regras que o código confere (não só o
 * prompt): triagem de urgência antes do modelo, resposta conferida contra a publicidade médica
 * e contra valores não autorizados, e transferência para a equipe quando algo foge do roteiro.
 */
export const INTENCOES = [
  'duvida',
  'agendar',
  'preco',
  'pos_operatorio',
  'reclamacao',
  'outro',
] as const
export type Intencao = (typeof INTENCOES)[number]

export interface Cirurgiao {
  readonly nome: string
  readonly crm: string
  readonly rqe: string
}

export interface PerfilClinica {
  readonly nome: string
  readonly cidade: string
  readonly endereco: string
  readonly telefone: string
  readonly cirurgioes: readonly Cirurgiao[]
  readonly procedimentos: readonly string[]
  /** Em centavos. É o único valor que a IA pode dizer: orçamento de cirurgia só após a avaliação. */
  readonly valorAvaliacao: number
  readonly duracaoAvaliacaoMin: number
}

export interface Turno {
  readonly de: 'paciente' | 'clinica'
  readonly texto: string
}

/** O que o modelo devolve, já validado na borda (adaptador de LLM). */
export interface SaidaModelo {
  readonly resposta: string
  readonly intencao: Intencao
  readonly qualificacao: Qualificacao
  readonly precisaHumano: boolean
}

export interface Prompt {
  readonly sistema: string
  readonly mensagens: readonly { readonly papel: 'user' | 'assistant'; readonly texto: string }[]
}

export type GerarResposta = (prompt: Prompt) => Promise<SaidaModelo>

export const MOTIVOS_TRANSFERENCIA = [
  'urgencia',
  'pos_operatorio',
  'pedido_do_paciente',
  'texto_reprovado',
  'valor_nao_autorizado',
  'modelo_pediu',
  'reclamacao',
] as const
export type MotivoTransferencia = (typeof MOTIVOS_TRANSFERENCIA)[number]

export type Decisao =
  | {
      readonly acao: 'responder'
      readonly texto: string
      readonly intencao: Intencao
      readonly qualificacao: Qualificacao
    }
  | {
      readonly acao: 'transferir'
      readonly motivo: MotivoTransferencia
      readonly textoAoPaciente: string
      readonly violacoes: readonly Violacao[]
      readonly qualificacao: Qualificacao
    }
  | { readonly acao: 'descadastrar'; readonly textoAoPaciente: string }

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const SINTOMAS =
  /\bfebre|\bsangr(amento|ando|ou)|\bfalta de ar|\bdor (muito )?(forte|insuportavel)|\bpus\b|\bsecrecao|\bpontos? (abriu|abriram|abrindo)|\binchac\w* (muito|de repente|repentin)|\bdesmai|\bpanturrilha (\w+ )?(inchada|doendo|vermelha)|\btrombose/
const POS_OPERATORIO =
  /\b(operei|fui operad[ao]|pos[- ]?operatorio|depois da (minha )?cirurgia|cirurgia que fiz)/
const DESCADASTRO =
  /^\s*(parar|pare|sair|stop|cancelar)\s*$|\bnao quero (mais )?receber|\bpara de me mandar/
const PEDE_HUMANO =
  /\b(falar|conversar) com (uma |um |a |o )?(pessoa|atendente|humano|alguem|secretaria)/

export type Triagem = 'urgencia' | 'pos_operatorio' | 'descadastro' | 'pedido_do_paciente'

/** Roda antes do modelo: nesses casos a IA nem é chamada. */
export const triar = (mensagem: string): Triagem | undefined => {
  const t = normalizar(mensagem)
  if (SINTOMAS.test(t)) return 'urgencia'
  if (DESCADASTRO.test(t)) return 'descadastro'
  if (POS_OPERATORIO.test(t)) return 'pos_operatorio'
  if (PEDE_HUMANO.test(t)) return 'pedido_do_paciente'
  return undefined
}

export const formatarReais = (centavos: number): string =>
  `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

/** Valores em reais citados no texto, em centavos. */
export const valoresCitados = (texto: string): number[] =>
  [...texto.matchAll(/R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/g)].map(
    (m) => Number((m[1] ?? '0').replace(/\./g, '')) * 100 + Number((m[2] ?? '0').padEnd(2, '0')),
  )

const TEXTO_TRANSFERENCIA: Readonly<Record<MotivoTransferencia, (c: PerfilClinica) => string>> = {
  urgencia: (c) =>
    `Pelo que você descreveu, é importante falar com a equipe médica agora. Ligue para ${c.telefone}. Se for grave ou fora do horário, procure o pronto-socorro mais próximo ou ligue 192 (SAMU). Já avisei a equipe por aqui.`,
  pos_operatorio: () =>
    'Dúvida de pós-operatório quem responde é a nossa equipe de enfermagem. Já passei sua mensagem e alguém te chama por aqui em instantes.',
  pedido_do_paciente: () => 'Claro! Já chamei alguém da equipe para continuar com você por aqui.',
  texto_reprovado: () =>
    'Essa pergunta eu prefiro que alguém da equipe te responda com calma. Já passei para eles e te chamam por aqui.',
  valor_nao_autorizado: (c) =>
    `O valor da cirurgia só sai depois da avaliação, porque depende do que o cirurgião indicar para você. A avaliação custa ${formatarReais(c.valorAvaliacao)}. Já pedi para a equipe te explicar os detalhes.`,
  modelo_pediu: () =>
    'Vou pedir para alguém da equipe continuar com você, tá? Te chamam por aqui em instantes.',
  reclamacao: () =>
    'Sinto muito por isso. Já passei sua mensagem para a coordenação e alguém te chama por aqui.',
}

const PERGUNTA: Readonly<Record<keyof Qualificacao, string>> = {
  procedimento: 'qual procedimento a pessoa tem interesse',
  prazo:
    'para quando ela pensa em fazer (até 3 meses, 3 a 6 meses, mais de 6 meses ou só pesquisando)',
  cidade: 'em que cidade ela mora',
  jaConsultou: 'se já passou em avaliação com outro cirurgião',
}

export const montarPrompt = (
  clinica: PerfilClinica,
  historico: readonly Turno[],
  qualificacao: Qualificacao,
  horarios: readonly string[],
): Prompt => {
  const falta = proximaPergunta(qualificacao)
  const sistema = [
    `Você atende o WhatsApp da ${clinica.nome}, clínica de cirurgia plástica em ${clinica.cidade}.`,
    'Escreva como uma recepcionista experiente: frases curtas, tom acolhedor, no máximo 3 frases, sem emoji em excesso.',
    `Cirurgiões: ${clinica.cirurgioes.map((c) => `${c.nome} (CRM ${c.crm}, RQE ${c.rqe})`).join('; ')}.`,
    `Procedimentos: ${clinica.procedimentos.join(', ')}.`,
    `Avaliação: ${formatarReais(clinica.valorAvaliacao)}, cerca de ${clinica.duracaoAvaliacaoMin} minutos, em ${clinica.endereco}.`,
    'Regras que você nunca quebra:',
    '- Não prometa nem garanta resultado, não diga que é sem risco ou sem cicatriz.',
    '- Não diga que um cirurgião ou a clínica é "o melhor", "o único" ou "referência".',
    '- Não indique procedimento nem dê opinião médica: quem indica é o cirurgião na avaliação.',
    '- O único valor que você pode dizer é o da avaliação. Valor de cirurgia: só depois da avaliação.',
    '- Não ofereça sorteio, brinde ou desconto.',
    '- Se não souber, se a pessoa reclamar ou pedir alguém, marque precisaHumano = true.',
    falta
      ? `Ainda falta saber ${PERGUNTA[falta]}: pergunte isso de forma natural, uma coisa por vez.`
      : 'Você já sabe o essencial: convide para a avaliação.',
    horarios.length > 0
      ? `Horários livres para avaliação: ${horarios.join('; ')}. Ofereça no máximo 3.`
      : 'Não há horários livres nos próximos dias: diga que a equipe vai ver um encaixe.',
    'Responda em JSON: {"resposta": string, "intencao": "duvida"|"agendar"|"preco"|"pos_operatorio"|"reclamacao"|"outro", "qualificacao": {"procedimento"?: string, "cidade"?: string, "prazo"?: "ate_3_meses"|"de_3_a_6_meses"|"mais_de_6_meses"|"so_pesquisando", "jaConsultou"?: boolean}, "precisaHumano": boolean}.',
  ].join('\n')
  return {
    sistema,
    mensagens: historico.map((t) => ({
      papel: t.de === 'paciente' ? ('user' as const) : ('assistant' as const),
      texto: t.texto,
    })),
  }
}

const transferir = (
  motivo: MotivoTransferencia,
  clinica: PerfilClinica,
  qualificacao: Qualificacao,
  violacoes: readonly Violacao[] = [],
): Decisao => ({
  acao: 'transferir',
  motivo,
  textoAoPaciente: TEXTO_TRANSFERENCIA[motivo](clinica),
  violacoes,
  qualificacao,
})

/** Confere a saída do modelo. Nada sai para o paciente sem passar por aqui. */
export const decidir = (saida: SaidaModelo, clinica: PerfilClinica): Decisao => {
  const violacoes = verificarTexto(saida.resposta)
  if (violacoes.length > 0) {
    return transferir('texto_reprovado', clinica, saida.qualificacao, violacoes)
  }
  if (valoresCitados(saida.resposta).some((v) => v !== clinica.valorAvaliacao)) {
    return transferir('valor_nao_autorizado', clinica, saida.qualificacao)
  }
  if (saida.intencao === 'reclamacao') return transferir('reclamacao', clinica, saida.qualificacao)
  if (saida.intencao === 'pos_operatorio') {
    return transferir('pos_operatorio', clinica, saida.qualificacao)
  }
  if (saida.precisaHumano) return transferir('modelo_pediu', clinica, saida.qualificacao)
  return {
    acao: 'responder',
    texto: saida.resposta.trim(),
    intencao: saida.intencao,
    qualificacao: saida.qualificacao,
  }
}

export interface Conversa {
  readonly clinica: PerfilClinica
  readonly historico: readonly Turno[]
  readonly qualificacao: Qualificacao
  readonly horarios: readonly string[]
}

export const atender = async (conversa: Conversa, gerar: GerarResposta): Promise<Decisao> => {
  const ultima = conversa.historico.at(-1)
  const triagem = ultima?.de === 'paciente' ? triar(ultima.texto) : undefined
  if (triagem === 'descadastro') {
    return {
      acao: 'descadastrar',
      textoAoPaciente:
        'Pronto, você não vai mais receber mensagens nossas. Se precisar, é só chamar por aqui.',
    }
  }
  if (triagem !== undefined) return transferir(triagem, conversa.clinica, conversa.qualificacao)
  const saida = await gerar(
    montarPrompt(conversa.clinica, conversa.historico, conversa.qualificacao, conversa.horarios),
  )
  return decidir(saida, conversa.clinica)
}
