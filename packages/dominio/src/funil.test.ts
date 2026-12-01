import { describe, expect, it } from 'vitest'
import { avancarSePuder, moverEtapa } from './funil.ts'

describe('moverEtapa', () => {
  it('segue o caminho normal até a cirurgia fechada', () => {
    expect(moverEtapa('novo', 'em_atendimento')).toEqual({ ok: true, etapa: 'em_atendimento' })
    expect(moverEtapa('compareceu', 'orcamento_enviado')).toMatchObject({ ok: true })
    expect(moverEtapa('orcamento_enviado', 'fechado')).toMatchObject({ ok: true })
  })

  it('não pula a avaliação: orçamento só depois de comparecer', () => {
    expect(moverEtapa('em_atendimento', 'orcamento_enviado')).toMatchObject({ ok: false })
  })

  it('perda exige motivo', () => {
    expect(moverEtapa('novo', 'perdido')).toEqual({
      ok: false,
      motivo: 'informe o motivo da perda',
    })
    expect(moverEtapa('novo', 'perdido', 'sem_resposta')).toEqual({
      ok: true,
      etapa: 'perdido',
      motivoPerda: 'sem_resposta',
    })
  })

  it('lead perdido pode ser reaberto; cirurgia fechada não volta', () => {
    expect(moverEtapa('perdido', 'em_atendimento')).toMatchObject({ ok: true })
    expect(moverEtapa('fechado', 'em_atendimento')).toMatchObject({ ok: false })
  })

  it('recusa mover para a mesma etapa', () => {
    expect(moverEtapa('novo', 'novo')).toMatchObject({ ok: false })
  })
})

describe('avancarSePuder', () => {
  it('avança quando o fato acontece', () => {
    expect(avancarSePuder('novo', 'em_atendimento')).toBe('em_atendimento')
    expect(avancarSePuder('em_atendimento', 'avaliacao_agendada')).toBe('avaliacao_agendada')
  })

  it('nunca regride nem tira do perdido sozinho', () => {
    expect(avancarSePuder('avaliacao_agendada', 'em_atendimento')).toBe('avaliacao_agendada')
    expect(avancarSePuder('perdido', 'em_atendimento')).toBe('perdido')
  })
})
