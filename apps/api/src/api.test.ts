import type { Prompt, SaidaModelo } from '@avalia/dominio'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco } from './banco/conexao.ts'
import { leads, mensagens, tarefas } from './banco/schema.ts'
import { conversoesFalsas } from './conversao/meta.ts'
import { semearDemo, TOKEN_DEMO } from './demo.ts'
import type { Deps } from './deps.ts'
import { processarFila } from './fila/fila.ts'
import { MANIPULADORES, rodarFila } from './fila/trabalhos.ts'
import { criarApp } from './http/app.ts'
import { llmDemo } from './llm/demo.ts'
import type { Llm } from './llm/llm.ts'
import { assinar, whatsappFalso } from './whatsapp/whatsapp.ts'

const SEGREDO = 'segredo-de-teste'
// Segunda, 30/11/2026, 09:00 em Cuiabá.
let agora = new Date('2026-11-30T13:00:00Z')

const montar = async (llm: Llm = llmDemo()) => {
  const db = await abrirBanco()
  const zap = whatsappFalso()
  const conv = conversoesFalsas()
  const deps: Deps = {
    db,
    llm,
    whatsapp: zap.canal,
    conversoes: conv.canal,
    relogio: () => agora,
    segredoWhatsApp: SEGREDO,
    tokenVerificacao: 'verifica',
    demo: false,
  }
  await semearDemo(deps)
  return { deps, app: criarApp(deps), zap, conv }
}

let wamid = 0
const webhook = (texto: string, de = '5565998887766') => {
  wamid++
  // Cada mensagem chega um pouco depois da anterior, como na vida real.
  agora = new Date(agora.getTime() + 30_000)
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: 'demo-numero' },
              contacts: [{ wa_id: de, profile: { name: 'Paciente Teste' } }],
              messages: [
                {
                  id: `wamid.${wamid}`,
                  from: de,
                  timestamp: String(Math.floor(agora.getTime() / 1000)),
                  type: 'text',
                  text: { body: texto },
                },
              ],
            },
          },
        ],
      },
    ],
  })
}

const postar = (
  app: ReturnType<typeof criarApp>,
  corpo: string,
  assinatura = assinar(corpo, SEGREDO),
) =>
  app.request('/webhook/whatsapp', {
    method: 'POST',
    body: corpo,
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': assinatura },
  })

const painel = (app: ReturnType<typeof criarApp>, caminho: string, init: RequestInit = {}) =>
  app.request(`/api/painel${caminho}`, {
    ...init,
    headers: { authorization: `Bearer ${TOKEN_DEMO}`, 'content-type': 'application/json' },
  })

const drenar = async (deps: Deps) => {
  for (let i = 0; i < 5; i++) await rodarFila(deps)
}

beforeEach(() => {
  agora = new Date('2026-11-30T13:00:00Z')
})

describe('webhook do WhatsApp', () => {
  it('recusa sem assinatura ou com assinatura errada', async () => {
    const { app } = await montar()
    const corpo = webhook('oi')
    expect((await postar(app, corpo, 'sha256=errada')).status).toBe(401)
    expect((await app.request('/webhook/whatsapp', { method: 'POST', body: corpo })).status).toBe(
      401,
    )
  })

  it('responde a verificação da Meta só com o token certo', async () => {
    const { app } = await montar()
    const ok = await app.request(
      '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=verifica&hub.challenge=123',
    )
    expect(await ok.text()).toBe('123')
    const nao = await app.request(
      '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=x&hub.challenge=123',
    )
    expect(nao.status).toBe(403)
  })

  it('webhook repetido pela Meta não duplica mensagem nem resposta', async () => {
    const { deps, app, zap } = await montar()
    const corpo = webhook('Oi, tenho interesse em lipo')
    expect((await postar(app, corpo)).status).toBe(200)
    expect((await postar(app, corpo)).status).toBe(200)
    await drenar(deps)
    const doPaciente = await deps.db
      .select()
      .from(mensagens)
      .where(eq(mensagens.idExterno, `wamid.${wamid}`))
    expect(doPaciente).toHaveLength(1)
    expect(zap.enviados).toHaveLength(1)
    expect(zap.enviados[0]?.para).toBe('+5565998887766')
  })
})

describe('atendimento', () => {
  it('IA conversa, qualifica o lead e move para "em atendimento"', async () => {
    const { deps, app, zap } = await montar()
    for (const t of [
      'Oi, tenho interesse em rinoplastia',
      'quero fazer em janeiro',
      'moro em Rondonópolis',
    ]) {
      await postar(app, webhook(t))
      await drenar(deps)
    }
    const [lead] = await deps.db.select().from(leads).where(eq(leads.telefone, '+5565998887766'))
    expect(lead?.etapa).toBe('em_atendimento')
    expect(lead?.qualificacao).toEqual({
      procedimento: 'rinoplastia',
      prazo: 'ate_3_meses',
      cidade: 'Rondonópolis',
    })
    expect(zap.enviados.map((e) => e.texto)).toHaveLength(3)
  })

  it('várias mensagens seguidas recebem uma resposta só', async () => {
    const { deps, app, zap } = await montar()
    await postar(app, webhook('oi'))
    await postar(app, webhook('tudo bem?'))
    await postar(app, webhook('queria saber de lipo'))
    await drenar(deps)
    expect(zap.enviados).toHaveLength(1)
  })

  it('resposta que promete resultado é barrada, guardada e a IA sai da conversa', async () => {
    const { deps, app, zap } = await montar()
    await postar(app, webhook('e fica natural mesmo?'))
    await drenar(deps)
    const [lead] = await deps.db.select().from(leads).where(eq(leads.telefone, '+5565998887766'))
    expect(lead).toMatchObject({ iaPausada: true, alerta: 'texto_reprovado' })
    expect(zap.enviados[0]?.texto).not.toContain('garantido')
    const [barrada] = await deps.db
      .select()
      .from(mensagens)
      .where(eq(mensagens.autor, 'ia'))
      .then((ms) => ms.filter((m) => m.leadId === lead?.id))
    expect(barrada?.detalhe).toMatchObject({
      respostaBarrada: 'Pode ficar tranquila, o resultado é garantido!',
    })
    // Com a IA pausada, nova mensagem não gera resposta automática.
    await postar(app, webhook('oi?'))
    await drenar(deps)
    expect(zap.enviados).toHaveLength(1)
  })

  it('preço de cirurgia inventado pelo modelo não chega ao paciente', async () => {
    const { deps, app, zap } = await montar()
    await postar(app, webhook('quanto custa a lipo?'))
    await drenar(deps)
    expect(zap.enviados[0]?.texto).not.toContain('12.000')
    expect(zap.enviados[0]?.texto).toContain('R$ 350')
  })

  it('urgência pós-operatória nem chama o modelo', async () => {
    let chamadas = 0
    const contando: Llm = {
      ...llmDemo(),
      gerarResposta: async (p: Prompt): Promise<SaidaModelo> => {
        chamadas++
        return llmDemo().gerarResposta(p)
      },
    }
    const { deps, app, zap } = await montar(contando)
    await postar(app, webhook('operei faz 5 dias e estou com febre'))
    await drenar(deps)
    expect(chamadas).toBe(0)
    expect(zap.enviados[0]?.texto).toContain('192')
  })
})

describe('agenda e conversões', () => {
  it('agendar avalia conflito, manda confirmação, lembretes e eventos para a Meta', async () => {
    const { deps, app, zap, conv } = await montar()
    await postar(app, webhook('Oi, tenho interesse em lipo'))
    await drenar(deps)
    const [lead] = await deps.db.select().from(leads).where(eq(leads.telefone, '+5565998887766'))
    const horarios = (await (await painel(app, '/horarios')).json()) as { inicio: string }[]
    // Um horário de outro dia, para ter confirmação na véspera e lembrete.
    const escolhido = horarios.find(
      (h) => new Date(h.inicio).getTime() > agora.getTime() + 30 * 3_600_000,
    )?.inicio
    const r = await painel(app, `/leads/${lead?.id}/consultas`, {
      method: 'POST',
      body: JSON.stringify({ inicio: escolhido }),
    })
    expect(r.status).toBe(201)
    const deNovo = await painel(app, `/leads/${lead?.id}/consultas`, {
      method: 'POST',
      body: JSON.stringify({ inicio: escolhido }),
    })
    expect(deNovo.status).toBe(409)
    await drenar(deps)
    expect(zap.enviados.at(-1)?.texto).toContain('Prontinho! Sua avaliação ficou para')
    const lembretes = await deps.db.select().from(tarefas).where(eq(tarefas.tipo, 'lembrete'))
    expect(lembretes.map((t) => t.payload['tipo']).sort()).toEqual(['confirmacao', 'lembrete'])
    expect(conv.enviados.map((e) => e.event_name)).toEqual(['Lead', 'Schedule'])
    // O tempo passa até o lembrete de 2h antes.
    agora = new Date(new Date(escolhido ?? '').getTime() - 2 * 3_600_000)
    await drenar(deps)
    expect(zap.enviados.at(-1)?.texto).toContain('Lembrete: sua avaliação é hoje')
  })

  it('cirurgia fechada manda Purchase com o valor do orçamento', async () => {
    const { deps, app, conv } = await montar()
    const lista = (await (await painel(app, '/leads')).json()) as { id: string; nome: string }[]
    const aline = lista.find((l) => l.nome === 'Aline Costa')
    const r = await painel(app, `/leads/${aline?.id}/etapa`, {
      method: 'POST',
      body: JSON.stringify({ para: 'fechado' }),
    })
    expect(r.status).toBe(200)
    await drenar(deps)
    expect(conv.enviados.at(-1)).toMatchObject({
      event_name: 'Purchase',
      custom_data: { currency: 'BRL', value: 18500 },
    })
  })

  it('funil recusa pulo de etapa e perda sem motivo', async () => {
    const { app } = await montar()
    const lista = (await (await painel(app, '/leads')).json()) as { id: string; nome: string }[]
    const juliana = lista.find((l) => l.nome === 'Juliana Prado')
    const pulo = await painel(app, `/leads/${juliana?.id}/etapa`, {
      method: 'POST',
      body: JSON.stringify({ para: 'fechado' }),
    })
    expect(pulo.status).toBe(422)
    const semMotivo = await painel(app, `/leads/${juliana?.id}/etapa`, {
      method: 'POST',
      body: JSON.stringify({ para: 'perdido' }),
    })
    expect(await semMotivo.json()).toEqual({ erro: 'informe o motivo da perda' })
  })
})

describe('fila', () => {
  it('falha volta com espera crescente e desiste depois de 5 tentativas', async () => {
    const { deps, app } = await montar()
    await postar(app, webhook('oi'))
    const quebrado = {
      ...MANIPULADORES,
      conversao: async () => Promise.reject(new Error('Meta fora do ar')),
    }
    for (let i = 0; i < 6; i++) {
      await processarFila(deps, quebrado)
      agora = new Date(agora.getTime() + 60 * 60_000)
    }
    const falhas = await deps.db.select().from(tarefas).where(eq(tarefas.status, 'falhou'))
    expect(falhas.length).toBeGreaterThan(0)
    expect(falhas[0]).toMatchObject({ tentativas: 5, erro: 'Meta fora do ar' })
  })
})

describe('painel e blog', () => {
  it('painel exige token', async () => {
    const { app } = await montar()
    expect((await app.request('/api/painel/leads')).status).toBe(401)
  })

  it('formulário do site cria lead e ignora robô', async () => {
    const { app, deps } = await montar()
    const enviar = (corpo: object) =>
      app.request('/api/formulario/demo-formulario', {
        method: 'POST',
        body: JSON.stringify(corpo),
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      })
    expect(
      (await enviar({ nome: 'Maria', telefone: '(66) 99999-1234', procedimento: 'rinoplastia' }))
        .status,
    ).toBe(201)
    expect((await enviar({ nome: 'Robô', telefone: '(66) 99999-0000', site: 'spam' })).status).toBe(
      201,
    )
    const novos = await deps.db.select().from(leads).where(eq(leads.origem, 'site'))
    expect(novos.map((l) => l.nome)).toContain('Maria')
    expect(novos.map((l) => l.nome)).not.toContain('Robô')
  })

  it('blog só publica revisado, assinado e limpo; a página mostra CRM e RQE', async () => {
    const { app } = await montar()
    const post = (await (
      await painel(app, '/posts/rascunho', {
        method: 'POST',
        body: JSON.stringify({
          tema: 'recuperação da rinoplastia',
          publico: 'adultos',
          palavrasChave: ['rinoplastia'],
        }),
      })
    ).json()) as { id: string; slug: string }
    const medico = JSON.stringify({ nome: 'Dra. Ana Souza', crm: 'MT 00000', rqe: '0000' })
    expect(
      (await painel(app, `/posts/${post.id}/publicar`, { method: 'POST', body: medico })).status,
    ).toBe(422)
    await painel(app, `/posts/${post.id}/revisao`, {
      method: 'POST',
      body: JSON.stringify({ revisadoPor: 'Hugo' }),
    })
    expect(
      (await painel(app, `/posts/${post.id}/publicar`, { method: 'POST', body: medico })).status,
    ).toBe(200)
    const html = await (await app.request(`/blog/clinica-exemplo/${post.slug}`)).text()
    expect(html).toContain('CRM MT 00000, RQE 0000')
    expect(html).toContain('<h2>')

    // Corrigir post no ar: sai do ar, volta a rascunho e precisa de nova revisão.
    expect(
      (
        await painel(app, `/posts/${post.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            titulo: 'Novo título',
            resumo: 'Novo resumo',
            corpo: 'Novo corpo do post.',
          }),
        })
      ).status,
    ).toBe(404)
    const tirado = (await (
      await painel(app, `/posts/${post.id}/despublicar`, { method: 'POST' })
    ).json()) as { estado: string; revisadoPor: string | null }
    expect(tirado).toMatchObject({ estado: 'rascunho', revisadoPor: null })
    expect((await app.request(`/blog/clinica-exemplo/${post.slug}`)).status).toBe(404)
    expect(
      (await painel(app, `/posts/${post.id}/publicar`, { method: 'POST', body: medico })).status,
    ).toBe(422)
    expect((await painel(app, `/posts/${post.id}/despublicar`, { method: 'POST' })).status).toBe(
      404,
    )
  })
})
