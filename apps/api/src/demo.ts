import { normalizarTelefone } from '@avalia/dominio'
import { clinicas, consultas, leads, mensagens, posts } from './banco/schema.ts'
import { sha256 } from './conversao/meta.ts'
import type { Deps } from './deps.ts'

export const TOKEN_DEMO = 'demo-avalia'

const HORA = 3_600_000

/**
 * Clínica de exemplo com leads em todas as etapas, para o painel abrir com cara de uso real.
 * Nomes e números são inventados.
 */
export const semearDemo = async (deps: Deps): Promise<void> => {
  const agora = deps.relogio()
  const [clinica] = await deps.db
    .insert(clinicas)
    .values({
      slug: 'clinica-exemplo',
      perfil: {
        nome: 'Clínica Exemplo',
        cidade: 'Cuiabá',
        endereco: 'Av. Historiador Rubens de Mendonça, 1000, sala 12',
        telefone: '(65) 3000-0000',
        cirurgioes: [{ nome: 'Dra. Ana Souza', crm: 'MT 00000', rqe: '0000' }],
        procedimentos: [
          'lipoaspiração',
          'abdominoplastia',
          'mamoplastia',
          'rinoplastia',
          'blefaroplastia',
        ],
        valorAvaliacao: 35000,
        duracaoAvaliacaoMin: 45,
      },
      regrasAgenda: {
        expediente: [1, 2, 3, 4, 5].flatMap((d) => [
          { diaSemana: d, inicio: '08:00', fim: '12:00' },
          { diaSemana: d, inicio: '14:00', fim: '18:00' },
        ]),
        duracaoMin: 45,
        antecedenciaMinHoras: 2,
        fusoMin: -240,
      },
      whatsappNumeroId: 'demo-numero',
      chaveFormulario: 'demo-formulario',
      tokenPainelHash: sha256(TOKEN_DEMO),
    })
    .returning()
  if (!clinica) throw new Error('semente falhou')

  for (const [i, e] of EXEMPLOS.entries()) await semearLead(deps, clinica.id, e, i, agora)
  await semearPost(deps, clinica.id, agora)
}

const EXEMPLOS = [
  {
    nome: 'Juliana Prado',
    tel: '65999110001',
    etapa: 'novo',
    origem: 'meta_lead_ads',
    q: { procedimento: 'lipoaspiração' },
  },
  {
    nome: 'Carla Menezes',
    tel: '65999110002',
    etapa: 'em_atendimento',
    origem: 'whatsapp',
    q: { procedimento: 'mamoplastia', prazo: 'ate_3_meses' },
  },
  {
    nome: 'Renata Lima',
    tel: '66999110003',
    etapa: 'em_atendimento',
    origem: 'site',
    q: { procedimento: 'rinoplastia', prazo: 'so_pesquisando' },
    alerta: 'texto_reprovado',
  },
  {
    nome: 'Patrícia Gomes',
    tel: '65999110004',
    etapa: 'avaliacao_agendada',
    origem: 'whatsapp',
    q: { procedimento: 'abdominoplastia', prazo: 'ate_3_meses', cidade: 'Cuiabá' },
  },
  {
    nome: 'Fernanda Rocha',
    tel: '65999110005',
    etapa: 'compareceu',
    origem: 'indicacao',
    q: { procedimento: 'blefaroplastia', prazo: 'de_3_a_6_meses' },
  },
  {
    nome: 'Aline Costa',
    tel: '66999110006',
    etapa: 'orcamento_enviado',
    origem: 'meta_lead_ads',
    q: { procedimento: 'lipoaspiração', prazo: 'ate_3_meses' },
    valor: 1850000,
  },
  {
    nome: 'Beatriz Nunes',
    tel: '65999110007',
    etapa: 'fechado',
    origem: 'whatsapp',
    q: { procedimento: 'mamoplastia' },
    valor: 2200000,
  },
  {
    nome: 'Sabrina Alves',
    tel: '65999110008',
    etapa: 'perdido',
    origem: 'site',
    q: { procedimento: 'rinoplastia' },
    motivo: 'preco',
  },
] as const

type Exemplo = (typeof EXEMPLOS)[number]

const semearLead = async (deps: Deps, clinicaId: string, e: Exemplo, i: number, agora: Date) => {
  const telefone = normalizarTelefone(e.tel)
  if (!telefone) throw new Error(`telefone de exemplo inválido: ${e.tel}`)
  const quando = new Date(agora.getTime() - (i + 1) * 5 * HORA)
  const [lead] = await deps.db
    .insert(leads)
    .values({
      clinicaId,
      nome: e.nome,
      telefone,
      origem: e.origem,
      etapa: e.etapa,
      qualificacao: e.q,
      ultimaMensagemEm: quando,
      criadoEm: quando,
      ...('valor' in e ? { valorOrcamentoCentavos: e.valor } : {}),
      ...('motivo' in e ? { motivoPerda: e.motivo } : {}),
      ...('alerta' in e ? { alerta: e.alerta, iaPausada: true } : {}),
    })
    .returning()
  if (!lead) return
  await deps.db.insert(mensagens).values([
    {
      clinicaId,
      leadId: lead.id,
      autor: 'paciente',
      texto: `Oi, queria saber sobre ${e.q.procedimento}`,
      criadoEm: quando,
    },
    {
      clinicaId,
      leadId: lead.id,
      autor: 'ia',
      texto: 'Oi! Que bom falar com você. Para quando você pensa em fazer?',
      criadoEm: new Date(quando.getTime() + 20_000),
    },
  ])
  if ('alerta' in e) await conversaBarrada(deps, clinicaId, lead.id, quando)
  if (e.etapa === 'avaliacao_agendada') await consultaDeAmanha(deps, clinicaId, lead.id, agora)
}

const conversaBarrada = async (deps: Deps, clinicaId: string, leadId: string, quando: Date) => {
  await deps.db.insert(mensagens).values([
    {
      clinicaId,
      leadId: leadId,
      autor: 'paciente',
      texto: 'E fica natural mesmo? Vai dar certo?',
      criadoEm: new Date(quando.getTime() + 60_000),
    },
    {
      clinicaId,
      leadId: leadId,
      autor: 'ia',
      texto:
        'Essa pergunta eu prefiro que alguém da equipe te responda com calma. Já passei para eles e te chamam por aqui.',
      detalhe: {
        transferencia: 'texto_reprovado',
        respostaBarrada: 'Pode ficar tranquila, o resultado é garantido!',
        violacoes: [{ regra: 'promessa_de_resultado', trecho: 'resultado e garantido' }],
      },
      criadoEm: new Date(quando.getTime() + 80_000),
    },
  ])
}

const consultaDeAmanha = async (deps: Deps, clinicaId: string, leadId: string, agora: Date) => {
  const amanha10h = new Date(agora.getTime() + 26 * HORA)
  amanha10h.setUTCMinutes(0, 0, 0)
  await deps.db.insert(consultas).values({
    clinicaId,
    leadId: leadId,
    inicio: amanha10h,
    fim: new Date(amanha10h.getTime() + 45 * 60_000),
  })
}

const semearPost = async (deps: Deps, clinicaId: string, agora: Date) => {
  await deps.db.insert(posts).values({
    clinicaId,
    slug: 'como-e-a-recuperacao-da-abdominoplastia',
    titulo: 'Como é a recuperação da abdominoplastia',
    resumo: 'O que costuma acontecer nas primeiras semanas e quais cuidados a equipe pede.',
    corpo: [
      '## As primeiras semanas',
      'A recuperação varia de pessoa para pessoa. Nos primeiros dias é comum sentir inchaço, desconforto e precisar andar levemente curvada. A cinta e a drenagem seguem a orientação da equipe.',
      '## Volta à rotina',
      'Trabalho de escritório costuma voltar entre 15 e 30 dias, e atividade física só com liberação do cirurgião. Cada caso tem o seu tempo.',
      '## Riscos',
      'Toda cirurgia tem riscos, como seroma, infecção e trombose. Por isso a avaliação inclui exames e uma conversa franca sobre o que esperar.',
      '## Próximo passo',
      'Quem pode indicar a abdominoplastia é o cirurgião, depois de examinar você. Se tem interesse, marque uma avaliação.',
    ].join('\n\n'),
    estado: 'publicado',
    revisadoPor: 'Equipe de marketing',
    responsavel: { nome: 'Dra. Ana Souza', crm: 'MT 00000', rqe: '0000' },
    publicadoEm: agora,
  })
}
