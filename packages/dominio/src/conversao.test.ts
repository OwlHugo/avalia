import { describe, expect, it } from 'vitest'
import { eventoDaEtapa } from './conversao.ts'

const hashFalso = (t: string) => `h(${t})`
const quando = new Date('2026-12-01T13:00:00Z')
const lead = { id: 'lead-1', telefone: '+5566996932147', email: ' Ana@Email.com ' }

describe('eventoDaEtapa', () => {
  it('avaliação agendada vira Schedule com dados normalizados antes do hash', () => {
    expect(eventoDaEtapa('avaliacao_agendada', lead, quando, hashFalso)).toEqual({
      event_name: 'Schedule',
      event_time: 1796130000,
      event_id: 'lead-1:avaliacao_agendada',
      action_source: 'system_generated',
      user_data: { ph: ['h(5566996932147)'], em: ['h(ana@email.com)'] },
    })
  })

  it('cirurgia fechada leva o valor; id do anúncio vai junto', () => {
    const e = eventoDaEtapa(
      'fechado',
      { id: 'lead-2', telefone: '+5565999990000', idLeadMeta: '9988' },
      quando,
      hashFalso,
      1850000,
    )
    expect(e?.custom_data).toEqual({ currency: 'BRL', value: 18500 })
    expect(e?.user_data).toEqual({ ph: ['h(5565999990000)'], lead_id: '9988' })
  })

  it('mesmo lead e etapa geram o mesmo event_id (a Meta descarta o repetido)', () => {
    const a = eventoDaEtapa('novo', lead, quando, hashFalso)
    const b = eventoDaEtapa('novo', lead, new Date(quando.getTime() + 60_000), hashFalso)
    expect(a?.event_id).toBe(b?.event_id)
  })

  it('etapa sem conversão não gera evento', () => {
    expect(eventoDaEtapa('compareceu', lead, quando, hashFalso)).toBeUndefined()
  })
})
