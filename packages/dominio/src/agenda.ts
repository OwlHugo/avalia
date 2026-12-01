/**
 * Agenda de avaliações. Mesma ideia do AgendaPower: horários saem do expediente do cirurgião,
 * fatiados pela duração da avaliação, menos o que já está ocupado e o que está em cima da hora.
 * Datas guardadas em UTC; o expediente é em hora local da clínica (fuso fixo, sem horário de verão
 * desde 2019 no Brasil).
 */
export interface Expediente {
  /** 0 = domingo ... 6 = sábado, no fuso da clínica. */
  readonly diaSemana: number
  /** "HH:MM" local. */
  readonly inicio: string
  readonly fim: string
}

export interface Intervalo {
  readonly inicio: Date
  readonly fim: Date
}

export interface RegrasAgenda {
  readonly expediente: readonly Expediente[]
  readonly duracaoMin: number
  readonly antecedenciaMinHoras: number
  /** Diferença para UTC em minutos (Brasília = -180). */
  readonly fusoMin: number
}

const MINUTO = 60_000
const DIA = 24 * 60 * MINUTO

const minutosDoDia = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** Meia-noite local do dia de `instante`, como instante UTC. */
const inicioDoDiaLocal = (instante: Date, fusoMin: number): Date => {
  const local = instante.getTime() + fusoMin * MINUTO
  return new Date(local - (local % DIA) - fusoMin * MINUTO)
}

const diaSemanaLocal = (instante: Date, fusoMin: number): number =>
  new Date(instante.getTime() + fusoMin * MINUTO).getUTCDay()

export const conflita = (a: Intervalo, b: Intervalo): boolean =>
  a.inicio < b.fim && b.inicio < a.fim

export const intervaloDe = (inicio: Date, duracaoMin: number): Intervalo => ({
  inicio,
  fim: new Date(inicio.getTime() + duracaoMin * MINUTO),
})

export const horariosLivres = (
  regras: RegrasAgenda,
  ocupados: readonly Intervalo[],
  agora: Date,
  dias: number,
): Date[] => {
  const limite = agora.getTime() + regras.antecedenciaMinHoras * 60 * MINUTO
  const livres: Date[] = []
  const primeiroDia = inicioDoDiaLocal(agora, regras.fusoMin)
  for (let d = 0; d < dias; d++) {
    const meiaNoite = new Date(primeiroDia.getTime() + d * DIA)
    const semana = diaSemanaLocal(meiaNoite, regras.fusoMin)
    for (const turno of regras.expediente.filter((e) => e.diaSemana === semana)) {
      const fim = minutosDoDia(turno.fim)
      for (
        let m = minutosDoDia(turno.inicio);
        m + regras.duracaoMin <= fim;
        m += regras.duracaoMin
      ) {
        const slot = intervaloDe(new Date(meiaNoite.getTime() + m * MINUTO), regras.duracaoMin)
        if (slot.inicio.getTime() < limite) continue
        if (ocupados.some((o) => conflita(o, slot))) continue
        livres.push(slot.inicio)
      }
    }
  }
  return livres
}

export type ValidacaoHorario =
  | { readonly ok: true }
  | { readonly ok: false; readonly motivo: 'fora_do_expediente' | 'conflito' | 'antecedencia' }

export const validarHorario = (
  regras: RegrasAgenda,
  ocupados: readonly Intervalo[],
  inicio: Date,
  agora: Date,
): ValidacaoHorario => {
  if (inicio.getTime() < agora.getTime() + regras.antecedenciaMinHoras * 60 * MINUTO) {
    return { ok: false, motivo: 'antecedencia' }
  }
  const meiaNoite = inicioDoDiaLocal(inicio, regras.fusoMin)
  const minuto = (inicio.getTime() - meiaNoite.getTime()) / MINUTO
  const semana = diaSemanaLocal(inicio, regras.fusoMin)
  const cabe = regras.expediente.some(
    (e) =>
      e.diaSemana === semana &&
      minuto >= minutosDoDia(e.inicio) &&
      minuto + regras.duracaoMin <= minutosDoDia(e.fim),
  )
  if (!cabe) return { ok: false, motivo: 'fora_do_expediente' }
  const slot = intervaloDe(inicio, regras.duracaoMin)
  if (ocupados.some((o) => conflita(o, slot))) return { ok: false, motivo: 'conflito' }
  return { ok: true }
}

export interface LembreteAgendado {
  readonly tipo: 'confirmacao' | 'lembrete'
  readonly quando: Date
}

/**
 * Confirmação na véspera às 10h e lembrete 2h antes. Marcou para hoje ou depois das 10h da
 * véspera: a própria mensagem de agendamento já confirma, então só vai o lembrete.
 */
export const agendarLembretes = (
  inicio: Date,
  agora: Date,
  fusoMin: number,
): LembreteAgendado[] => {
  const vesperaDezHoras = new Date(
    inicioDoDiaLocal(inicio, fusoMin).getTime() - DIA + 10 * 60 * MINUTO,
  )
  const duasHorasAntes = new Date(inicio.getTime() - 2 * 60 * MINUTO)
  const lembretes: LembreteAgendado[] = []
  if (vesperaDezHoras > agora) lembretes.push({ tipo: 'confirmacao', quando: vesperaDezHoras })
  if (duasHorasAntes > agora) lembretes.push({ tipo: 'lembrete', quando: duasHorasAntes })
  return lembretes
}

/** "terça, 02/12 às 14:30" no fuso da clínica, para mensagens ao paciente. */
export const descreverHorario = (instante: Date, fusoMin: number): string => {
  const local = new Date(instante.getTime() + fusoMin * MINUTO)
  const dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
  const dois = (n: number) => String(n).padStart(2, '0')
  return `${dias[local.getUTCDay()]}, ${dois(local.getUTCDate())}/${dois(local.getUTCMonth() + 1)} às ${dois(local.getUTCHours())}:${dois(local.getUTCMinutes())}`
}
