import { describe, expect, it } from 'vitest'
import { mesclarQualificacao, proximaPergunta, temperatura } from './qualificacao.ts'

describe('qualificacao', () => {
  it('resposta nova vence, campo não citado fica', () => {
    expect(
      mesclarQualificacao(
        { procedimento: 'lipoaspiração', cidade: 'Cuiabá' },
        { prazo: 'ate_3_meses', cidade: 'Rondonópolis' },
      ),
    ).toEqual({ procedimento: 'lipoaspiração', cidade: 'Rondonópolis', prazo: 'ate_3_meses' })
  })

  it('guarda o "já consultou" mesmo quando é falso', () => {
    expect(mesclarQualificacao({ jaConsultou: true }, { jaConsultou: false })).toEqual({
      jaConsultou: false,
    })
  })

  it.each([
    [{}, 'frio'],
    [{ procedimento: 'rinoplastia', prazo: 'ate_3_meses' }, 'quente'],
    [{ procedimento: 'rinoplastia', prazo: 'de_3_a_6_meses' }, 'morno'],
    [{ procedimento: 'rinoplastia' }, 'morno'],
    [{ procedimento: 'rinoplastia', prazo: 'mais_de_6_meses' }, 'frio'],
    [{ procedimento: 'rinoplastia', prazo: 'so_pesquisando' }, 'frio'],
  ] as const)('%o é %s', (q, esperado) => {
    expect(temperatura(q)).toBe(esperado)
  })

  it('pergunta procedimento, depois prazo, depois cidade', () => {
    expect(proximaPergunta({})).toBe('procedimento')
    expect(proximaPergunta({ procedimento: 'lipo' })).toBe('prazo')
    expect(proximaPergunta({ procedimento: 'lipo', prazo: 'ate_3_meses' })).toBe('cidade')
    expect(
      proximaPergunta({ procedimento: 'lipo', prazo: 'ate_3_meses', cidade: 'Cuiabá' }),
    ).toBeUndefined()
  })
})
