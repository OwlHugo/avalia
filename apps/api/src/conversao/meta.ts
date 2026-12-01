import { createHash } from 'node:crypto'
import type { EventoConversao } from '@avalia/dominio'

export interface Conversoes {
  readonly enviar: (evento: EventoConversao) => Promise<void>
}

export const sha256 = (texto: string): string => createHash('sha256').update(texto).digest('hex')

interface OpcoesMeta {
  readonly pixelId: string
  readonly token: string
  readonly versao: string
  readonly fetch?: typeof fetch
}

/** API de Conversões da Meta (envio do servidor, não depende do navegador do paciente). */
export const conversoesMeta = (op: OpcoesMeta): Conversoes => ({
  enviar: async (evento) => {
    const r = await (op.fetch ?? fetch)(
      `https://graph.facebook.com/${op.versao}/${op.pixelId}/events`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: [evento], access_token: op.token }),
        signal: AbortSignal.timeout(15_000),
      },
    )
    if (!r.ok) throw new Error(`API de Conversões respondeu ${r.status}`)
  },
})

export const conversoesFalsas = () => {
  const enviados: EventoConversao[] = []
  const canal: Conversoes = {
    enviar: async (e) => {
      enviados.push(e)
    },
  }
  return { canal, enviados }
}
