import { describe, expect, it } from 'vitest'
import { formatarTelefone, normalizarTelefone } from './telefone.ts'

describe('normalizarTelefone', () => {
  it.each([
    ['(66) 9 9693-2147', '+5566996932147'],
    ['066996932147', '+5566996932147'],
    ['+55 66 99693 2147', '+5566996932147'],
    ['5566996932147', '+5566996932147'],
    ['6696932147', '+5566996932147'],
    ['(11) 3456-7890', '+551134567890'],
  ])('%s vira %s', (entrada, esperado) => {
    expect(normalizarTelefone(entrada)).toBe(esperado)
  })

  it.each(['123', '(00) 99999-9999', '4466996932147', '(66) 89693-2147', ''])(
    'recusa %s',
    (entrada) => {
      expect(normalizarTelefone(entrada)).toBeUndefined()
    },
  )

  it('formata para o painel', () => {
    const t = normalizarTelefone('66996932147')
    expect(t && formatarTelefone(t)).toBe('(66) 99693-2147')
  })
})
