import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  agendarLembretes,
  conflita,
  descreverHorario,
  horariosLivres,
  intervaloDe,
  type RegrasAgenda,
  validarHorario,
} from './agenda.ts'

const BRASILIA = -180
// Segunda e quarta, 14h às 18h, avaliação de 45 min.
const regras: RegrasAgenda = {
  expediente: [
    { diaSemana: 1, inicio: '14:00', fim: '18:00' },
    { diaSemana: 3, inicio: '14:00', fim: '18:00' },
  ],
  duracaoMin: 45,
  antecedenciaMinHoras: 2,
  fusoMin: BRASILIA,
}
// Segunda, 30/11/2026, 09:00 em Brasília.
const segundaManha = new Date('2026-11-30T12:00:00Z')
const local = (iso: string) => new Date(`${iso}-03:00`)

describe('horariosLivres', () => {
  it('fatia o expediente pela duração da avaliação', () => {
    const livres = horariosLivres(regras, [], segundaManha, 1)
    expect(livres.map((d) => descreverHorario(d, BRASILIA))).toEqual([
      'segunda, 30/11 às 14:00',
      'segunda, 30/11 às 14:45',
      'segunda, 30/11 às 15:30',
      'segunda, 30/11 às 16:15',
      'segunda, 30/11 às 17:00',
    ])
  })

  it('tira o que está ocupado e o que está em cima da hora', () => {
    const ocupado = intervaloDe(local('2026-11-30T14:45'), 45)
    const agora = local('2026-11-30T12:30')
    const livres = horariosLivres(regras, [ocupado], agora, 1)
    expect(livres.map((d) => descreverHorario(d, BRASILIA))).toEqual([
      'segunda, 30/11 às 15:30',
      'segunda, 30/11 às 16:15',
      'segunda, 30/11 às 17:00',
    ])
  })

  it('só oferece dias com expediente', () => {
    const livres = horariosLivres(regras, [], segundaManha, 7)
    const dias = new Set(livres.map((d) => descreverHorario(d, BRASILIA).split(',')[0]))
    expect([...dias]).toEqual(['segunda', 'quarta'])
  })

  it('propriedade: nenhum horário oferecido conflita com um ocupado', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 7 * 24 * 4 }), { maxLength: 15 }),
        (quartos) => {
          const ocupados = quartos.map((q) =>
            intervaloDe(new Date(segundaManha.getTime() + q * 15 * 60_000), 45),
          )
          const livres = horariosLivres(regras, ocupados, segundaManha, 7)
          return livres.every((l) => !ocupados.some((o) => conflita(o, intervaloDe(l, 45))))
        },
      ),
    )
  })
})

describe('validarHorario', () => {
  it('aceita horário dentro do expediente e livre', () => {
    expect(validarHorario(regras, [], local('2026-12-02T15:00'), segundaManha)).toEqual({
      ok: true,
    })
  })

  it('recusa fora do expediente, conflito e antecedência', () => {
    expect(validarHorario(regras, [], local('2026-12-01T15:00'), segundaManha)).toEqual({
      ok: false,
      motivo: 'fora_do_expediente',
    })
    expect(validarHorario(regras, [], local('2026-11-30T17:30'), segundaManha)).toEqual({
      ok: false,
      motivo: 'fora_do_expediente',
    })
    const ocupado = intervaloDe(local('2026-12-02T15:00'), 45)
    expect(validarHorario(regras, [ocupado], local('2026-12-02T15:30'), segundaManha)).toEqual({
      ok: false,
      motivo: 'conflito',
    })
    expect(validarHorario(regras, [], local('2026-11-30T10:00'), segundaManha)).toEqual({
      ok: false,
      motivo: 'antecedencia',
    })
  })
})

describe('agendarLembretes', () => {
  it('confirma na véspera às 10h e lembra 2h antes', () => {
    const l = agendarLembretes(local('2026-12-02T15:00'), segundaManha, BRASILIA)
    expect(l).toEqual([
      { tipo: 'confirmacao', quando: local('2026-12-01T10:00') },
      { tipo: 'lembrete', quando: local('2026-12-02T13:00') },
    ])
  })

  it('avaliação para hoje só leva o lembrete (o agendamento já confirmou)', () => {
    const l = agendarLembretes(local('2026-11-30T17:00'), segundaManha, BRASILIA)
    expect(l).toEqual([{ tipo: 'lembrete', quando: local('2026-11-30T15:00') }])
  })

  it('em cima da hora não manda nada', () => {
    expect(agendarLembretes(local('2026-11-30T10:00'), segundaManha, BRASILIA)).toEqual([])
  })
})
