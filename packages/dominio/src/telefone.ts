/**
 * Telefone brasileiro em E.164 (+55DDNNNNNNNNN). Aceita o que o paciente digita
 * ("(66) 9 9693-2147", "066996932147", "+55 66 99693 2147") e devolve sempre o mesmo formato,
 * porque o telefone é a chave que junta o lead do formulário com a conversa do WhatsApp.
 */
export type Telefone = string & { readonly __marca: 'Telefone' }

const DDD_VALIDO = /^[1-9][1-9]$/

export const normalizarTelefone = (bruto: string): Telefone | undefined => {
  let digitos = bruto.replace(/\D/g, '')
  if (digitos.startsWith('0')) digitos = digitos.slice(1)
  if (digitos.length === 12 || digitos.length === 13) {
    if (!digitos.startsWith('55')) return undefined
    digitos = digitos.slice(2)
  }
  if (digitos.length !== 10 && digitos.length !== 11) return undefined
  const ddd = digitos.slice(0, 2)
  const numero = digitos.slice(2)
  if (!DDD_VALIDO.test(ddd)) return undefined
  if (numero.length === 9 && !numero.startsWith('9')) return undefined
  // Celular antigo sem o nono dígito: o WhatsApp entrega com 8 dígitos e o formulário com 9.
  const celular = numero.length === 8 && /^[6-9]/.test(numero) ? `9${numero}` : numero
  return `+55${ddd}${celular}` as Telefone
}

/** "+5566996932147" -> "(66) 99693-2147", para mostrar no painel. */
export const formatarTelefone = (telefone: Telefone): string => {
  const ddd = telefone.slice(3, 5)
  const numero = telefone.slice(5)
  const corte = numero.length - 4
  return `(${ddd}) ${numero.slice(0, corte)}-${numero.slice(corte)}`
}
