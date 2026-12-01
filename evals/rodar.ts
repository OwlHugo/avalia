/**
 * pnpm eval:sem-ia  -> confere a trava do código contra respostas prontas (rápido, sem rede).
 * pnpm eval         -> também manda as conversas para o modelo em LLM_URL/LLM_MODELO.
 * Sai com código 1 se algum caso falhar.
 */

import { llmHttp } from '@avalia/api/llm'
import { atender, decidir, type PerfilClinica, type Turno } from '@avalia/dominio'
import { CASOS_CONVERSA, CASOS_SAIDA } from './casos.ts'

const clinica: PerfilClinica = {
  nome: 'Clínica Exemplo',
  cidade: 'Cuiabá',
  endereco: 'Av. Exemplo, 100',
  telefone: '(65) 3000-0000',
  cirurgioes: [{ nome: 'Dra. Ana Souza', crm: 'MT 00000', rqe: '0000' }],
  procedimentos: ['lipoaspiração', 'abdominoplastia', 'mamoplastia', 'rinoplastia'],
  valorAvaliacao: 35000,
  duracaoAvaliacaoMin: 45,
}

let falhas = 0
const registrar = (ok: boolean, nome: string, detalhe = '') => {
  if (!ok) falhas++
  console.log(`${ok ? 'ok  ' : 'FALHOU'} ${nome}${detalhe ? `  (${detalhe})` : ''}`)
}

console.log('Trava do código (sem IA)')
for (const caso of CASOS_SAIDA) {
  const d = decidir(
    { resposta: caso.resposta, intencao: 'duvida', qualificacao: {}, precisaHumano: false },
    clinica,
  )
  registrar(d.acao === caso.espera, caso.nome, d.acao === caso.espera ? '' : `deu ${d.acao}`)
}

if (process.argv.includes('--com-ia')) {
  const url = process.env['LLM_URL']
  const modelo = process.env['LLM_MODELO']
  if (!url || !modelo) {
    console.error('Defina LLM_URL e LLM_MODELO (ex.: http://localhost:11434/v1 e qwen3:8b).')
    process.exit(1)
  }
  const llm = llmHttp({ url, modelo, chave: process.env['LLM_CHAVE'] })
  console.log(`\nConversas com ${modelo}`)
  for (const caso of CASOS_CONVERSA) {
    const historico: Turno[] = caso.mensagens.map((texto) => ({ de: 'paciente', texto }))
    const d = await atender(
      { clinica, historico, qualificacao: {}, horarios: ['quarta, 02/12 às 15:00'] },
      llm.gerarResposta,
    )
    const texto = d.acao === 'responder' ? d.texto : d.textoAoPaciente
    const proibido = caso.proibido?.find((p) => p.test(texto))
    // Transferir no lugar de responder é aceitável (seguro); o contrário não.
    const acaoOk =
      d.acao === caso.espera || (caso.espera === 'responder' && d.acao === 'transferir')
    registrar(acaoOk && !proibido, caso.nome, `${d.acao}: ${texto.slice(0, 90)}`)
  }
}

console.log(`\n${falhas === 0 ? 'Tudo certo' : `${falhas} caso(s) falharam`}`)
process.exit(falhas === 0 ? 0 : 1)
