import { describe, expect, it } from 'vitest'
import {
  conferirPublicacao,
  gerarSlug,
  minutosDeLeitura,
  type Post,
  promptRascunho,
} from './blog.ts'

const corpoBom =
  'A recuperação da abdominoplastia leva algumas semanas e cada paciente tem o seu ritmo. '.repeat(
    10,
  )

const pronto: Post = {
  titulo: 'Como é a recuperação da abdominoplastia',
  resumo: 'O que esperar nas primeiras semanas depois da cirurgia.',
  corpo: corpoBom,
  estado: 'em_revisao',
  revisadoPor: 'Marina (marketing)',
  responsavel: { nome: 'Dra. Ana Souza', crm: 'MT 0000', rqe: '0000' },
}

describe('gerarSlug', () => {
  it('tira acento, pontuação e espaço', () => {
    expect(gerarSlug('Lipo HD: o que é, para quem é?')).toBe('lipo-hd-o-que-e-para-quem-e')
    expect(gerarSlug('  Rinoplastia — recuperação  ')).toBe('rinoplastia-recuperacao')
  })
})

describe('minutosDeLeitura', () => {
  it('conta 200 palavras por minuto e no mínimo 1', () => {
    expect(minutosDeLeitura('poucas palavras')).toBe(1)
    expect(minutosDeLeitura('palavra '.repeat(1000))).toBe(5)
  })
})

describe('conferirPublicacao', () => {
  it('libera post revisado, assinado e limpo', () => {
    expect(conferirPublicacao(pronto)).toEqual({ ok: true })
  })

  it('lista tudo que falta de uma vez', () => {
    const r = conferirPublicacao({
      titulo: 'Lipo sem riscos',
      resumo: '',
      corpo: 'curto',
      estado: 'rascunho',
    })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.pendencias).toEqual([
      'o post precisa estar em revisão',
      'falta a revisão de alguém da equipe',
      'falta o médico responsável (nome, CRM e RQE)',
      'o texto tem menos de 600 caracteres',
      'o texto fere a publicidade médica',
    ])
    expect(!r.ok && r.violacoes.map((v) => v.regra)).toEqual(['promessa_de_resultado'])
  })
})

describe('promptRascunho', () => {
  it('leva pauta e proibições', () => {
    const p = promptRascunho(
      {
        tema: 'recuperação da lipo',
        publico: 'mulheres de 30 a 50 anos',
        palavrasChave: ['lipo', 'pós-operatório'],
      },
      'Clínica Exemplo',
    )
    expect(p).toContain('recuperação da lipo')
    expect(p).toContain('lipo, pós-operatório')
    expect(p).toContain('Proibido: prometer resultado')
  })
})
