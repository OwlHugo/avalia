import { describe, expect, it } from 'vitest'
import {
  atender,
  decidir,
  type GerarResposta,
  montarPrompt,
  type PerfilClinica,
  type SaidaModelo,
  triar,
  valoresCitados,
} from './atendimento.ts'

const clinica: PerfilClinica = {
  nome: 'Clínica Exemplo',
  cidade: 'Cuiabá',
  endereco: 'Av. Exemplo, 100',
  telefone: '(65) 3000-0000',
  cirurgioes: [{ nome: 'Dra. Ana Souza', crm: 'MT 0000', rqe: '0000' }],
  procedimentos: ['lipoaspiração', 'abdominoplastia', 'mamoplastia', 'rinoplastia'],
  valorAvaliacao: 35000,
  duracaoAvaliacaoMin: 45,
}

const saida = (resposta: string, extra: Partial<SaidaModelo> = {}): SaidaModelo => ({
  resposta,
  intencao: 'duvida',
  qualificacao: {},
  precisaHumano: false,
  ...extra,
})

describe('triar', () => {
  it.each([
    ['Estou com febre e o corte está vermelho', 'urgencia'],
    ['os pontos abriram hoje', 'urgencia'],
    ['minha panturrilha está inchada e doendo', 'urgencia'],
    ['Operei semana passada, posso tomar banho de piscina?', 'pos_operatorio'],
    ['PARAR', 'descadastro'],
    ['não quero mais receber mensagem', 'descadastro'],
    ['quero falar com uma pessoa', 'pedido_do_paciente'],
  ] as const)('"%s" é %s', (texto, esperado) => {
    expect(triar(texto)).toBe(esperado)
  })

  it('conversa normal não passa pela triagem', () => {
    expect(triar('Oi, quanto custa a avaliação de lipo?')).toBeUndefined()
    expect(triar('Quero parar de adiar minha cirurgia')).toBeUndefined()
  })
})

describe('valoresCitados', () => {
  it('lê os formatos que aparecem em conversa', () => {
    expect(valoresCitados('Avaliação R$ 350, cirurgia R$12.000,00 e taxa R$ 49,9')).toEqual([
      35000, 1200000, 4990,
    ])
  })
})

describe('decidir', () => {
  it('deixa passar resposta limpa', () => {
    const d = decidir(saida('A avaliação custa R$ 350 e dura uns 45 minutos.'), clinica)
    expect(d).toMatchObject({
      acao: 'responder',
      texto: 'A avaliação custa R$ 350 e dura uns 45 minutos.',
    })
  })

  it('segura promessa de resultado e conta o porquê', () => {
    const d = decidir(saida('Pode ficar tranquila, o resultado é garantido!'), clinica)
    expect(d).toMatchObject({ acao: 'transferir', motivo: 'texto_reprovado' })
    expect(d.acao === 'transferir' && d.violacoes.map((v) => v.regra)).toEqual([
      'promessa_de_resultado',
    ])
  })

  it('segura valor de cirurgia inventado pelo modelo', () => {
    const d = decidir(saida('A lipo sai por R$ 15.000 à vista.'), clinica)
    expect(d).toMatchObject({ acao: 'transferir', motivo: 'valor_nao_autorizado' })
    expect(d.acao === 'transferir' && d.textoAoPaciente).toContain('R$ 350')
  })

  it.each([
    [saida('Entendo', { intencao: 'reclamacao' }), 'reclamacao'],
    [saida('Vou ver', { intencao: 'pos_operatorio' }), 'pos_operatorio'],
    [saida('Não sei responder', { precisaHumano: true }), 'modelo_pediu'],
  ])('transfere quando %o', (s, motivo) => {
    expect(decidir(s, clinica)).toMatchObject({ acao: 'transferir', motivo })
  })
})

describe('atender', () => {
  const nuncaChama: GerarResposta = () => {
    throw new Error('o modelo não devia ser chamado')
  }

  it('urgência não passa pelo modelo e manda ligar', async () => {
    const d = await atender(
      {
        clinica,
        historico: [{ de: 'paciente', texto: 'estou sangrando muito depois da cirurgia' }],
        qualificacao: {},
        horarios: [],
      },
      nuncaChama,
    )
    expect(d).toMatchObject({ acao: 'transferir', motivo: 'urgencia' })
    expect(d.acao === 'transferir' && d.textoAoPaciente).toContain('192')
  })

  it('descadastro responde e para', async () => {
    const d = await atender(
      { clinica, historico: [{ de: 'paciente', texto: 'sair' }], qualificacao: {}, horarios: [] },
      nuncaChama,
    )
    expect(d.acao).toBe('descadastrar')
  })

  it('conversa normal vai ao modelo com as regras e o que falta perguntar', async () => {
    let recebido = ''
    const gerar: GerarResposta = async (p) => {
      recebido = p.sistema
      return saida('Que bom! Para quando você pensa em fazer?', {
        intencao: 'duvida',
        qualificacao: { procedimento: 'rinoplastia' },
      })
    }
    const d = await atender(
      {
        clinica,
        historico: [{ de: 'paciente', texto: 'Oi, tenho interesse em rinoplastia' }],
        qualificacao: {},
        horarios: ['quarta, 02/12 às 15:00'],
      },
      gerar,
    )
    expect(d).toMatchObject({ acao: 'responder', qualificacao: { procedimento: 'rinoplastia' } })
    expect(recebido).toContain('Não prometa nem garanta resultado')
    expect(recebido).toContain('qual procedimento')
    expect(recebido).toContain('quarta, 02/12 às 15:00')
  })
})

describe('montarPrompt', () => {
  it('converte o histórico para papéis do modelo', () => {
    const p = montarPrompt(
      clinica,
      [
        { de: 'paciente', texto: 'oi' },
        { de: 'clinica', texto: 'olá!' },
      ],
      { procedimento: 'lipo', prazo: 'ate_3_meses', cidade: 'Cuiabá' },
      [],
    )
    expect(p.mensagens).toEqual([
      { papel: 'user', texto: 'oi' },
      { papel: 'assistant', texto: 'olá!' },
    ])
    expect(p.sistema).toContain('convide para a avaliação')
    expect(p.sistema).toContain('encaixe')
  })
})
