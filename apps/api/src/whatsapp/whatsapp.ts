import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

export interface WhatsApp {
  /** Devolve o wamid da mensagem enviada. */
  readonly enviarTexto: (numeroId: string, para: string, texto: string) => Promise<string>
}

interface OpcoesWhatsApp {
  readonly token: string
  readonly versao: string
  readonly fetch?: typeof fetch
}

const RespostaEnvio = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) })

/** API oficial (Cloud API). Texto livre só vale dentro da janela de 24h aberta pelo paciente. */
export const whatsappCloud = (op: OpcoesWhatsApp): WhatsApp => ({
  enviarTexto: async (numeroId, para, texto) => {
    const r = await (op.fetch ?? fetch)(
      `https://graph.facebook.com/${op.versao}/${numeroId}/messages`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${op.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: para.replace(/\D/g, ''),
          type: 'text',
          text: { body: texto },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    )
    if (!r.ok) throw new Error(`WhatsApp respondeu ${r.status}`)
    const corpo = RespostaEnvio.parse(await r.json())
    return corpo.messages[0]?.id ?? ''
  },
})

/** Na demo e nos testes: guarda o que seria enviado. */
export const whatsappFalso = () => {
  const enviados: { numeroId: string; para: string; texto: string }[] = []
  const canal: WhatsApp = {
    enviarTexto: async (numeroId, para, texto) => {
      enviados.push({ numeroId, para, texto })
      return `wamid.falso.${enviados.length}`
    },
  }
  return { canal, enviados }
}

/**
 * A Meta assina o corpo cru com o app secret (HMAC-SHA256) no cabeçalho X-Hub-Signature-256.
 * Conferir antes de ler o JSON; comparação em tempo constante.
 */
export const assinaturaValida = (
  corpoCru: string,
  cabecalho: string | undefined,
  segredo: string,
): boolean => {
  if (!cabecalho?.startsWith('sha256=')) return false
  const esperado = Buffer.from(
    `sha256=${createHmac('sha256', segredo).update(corpoCru).digest('hex')}`,
  )
  const recebido = Buffer.from(cabecalho)
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido)
}

export const assinar = (corpoCru: string, segredo: string): string =>
  `sha256=${createHmac('sha256', segredo).update(corpoCru).digest('hex')}`

/** Só o pedaço do webhook que interessa: mensagens de texto recebidas. Status e outros tipos passam batido. */
export const WebhookSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }),
            contacts: z
              .array(
                z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).optional() }),
              )
              .optional(),
            messages: z
              .array(
                z.object({
                  id: z.string(),
                  from: z.string(),
                  timestamp: z.string(),
                  type: z.string(),
                  text: z.object({ body: z.string().max(4096) }).optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
})

export interface MensagemRecebida {
  readonly numeroId: string
  readonly idExterno: string
  readonly de: string
  readonly nome: string | undefined
  readonly texto: string
  readonly quando: Date
}

export const extrairMensagens = (payload: z.infer<typeof WebhookSchema>): MensagemRecebida[] =>
  payload.entry.flatMap((e) =>
    e.changes.flatMap((c) =>
      (c.value.messages ?? [])
        .filter((m) => m.type === 'text' && m.text !== undefined)
        .map((m) => ({
          numeroId: c.value.metadata.phone_number_id,
          idExterno: m.id,
          de: m.from,
          nome: c.value.contacts?.find((ct) => ct.wa_id === m.from)?.profile?.name,
          texto: m.text?.body ?? '',
          quando: new Date(Number(m.timestamp) * 1000),
        })),
    ),
  )
