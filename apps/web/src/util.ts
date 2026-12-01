import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Busca e guarda o resultado; `recarregar` refaz sem piscar a tela (mantém o dado antigo).
 * `chave` refaz a busca quando muda (id do lead, versão dos dados).
 */
export const useDados = <T>(buscar: () => Promise<T>, chave: string | number = '') => {
  const [dados, setDados] = useState<T>()
  const [erro, setErro] = useState<string>()
  const busca = useRef(buscar)
  busca.current = buscar
  // biome-ignore lint/correctness/useExhaustiveDependencies: a chave é justamente o gatilho da nova busca
  const recarregar = useCallback(async () => {
    try {
      setDados(await busca.current())
      setErro(undefined)
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    }
  }, [chave])
  useEffect(() => {
    void recarregar()
  }, [recarregar])
  return { dados, erro, recarregar }
}

const reais = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
export const formatarReais = (centavos: number) => reais.format(centavos / 100)

const dataHora = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Cuiaba',
})
export const formatarDataHora = (iso: string) => dataHora.format(new Date(iso))

const hora = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Cuiaba',
})
export const formatarHora = (iso: string) => hora.format(new Date(iso))

export const tempoAtras = (iso: string | null, agora = Date.now()) => {
  if (!iso) return ''
  const min = Math.round((agora - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? 'há 1 dia' : `há ${d} dias`
}

/** Telefone E.164 brasileiro para leitura: +5565999990000 → (65) 99999-0000. */
export const telefoneLegivel = (e164: string) => {
  const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164
}
