import { enviarConversao, lembrar } from '../agenda/agenda.ts'
import { enviarWhatsApp, responder } from '../atendimento/responder.ts'
import type { TipoTarefa } from '../banco/schema.ts'
import { type Manipulador, processarFila } from './fila.ts'

export const MANIPULADORES: Readonly<Record<TipoTarefa, Manipulador>> = {
  responder: (deps, t) => responder(deps, t.payload),
  enviar_whatsapp: (deps, t) => enviarWhatsApp(deps, t.payload),
  lembrete: (deps, t) => lembrar(deps, t.payload),
  conversao: (deps, t) => enviarConversao(deps, t.payload),
}

export const rodarFila = (deps: Parameters<typeof processarFila>[0]) =>
  processarFila(deps, MANIPULADORES)
