import { EXPLICACAO, type Regra, verificarTexto } from '@avalia/dominio'
import { REGRA_CURTA } from './textos.ts'

/** Marca da Avalia: o "A" com a linha tracejada da caneta de marcação cirúrgica. */
export const Logo = ({ tamanho = 30 }: { tamanho?: number }) => (
  <svg className="logo" width={tamanho} height={tamanho} viewBox="0 0 30 30" aria-hidden="true">
    <rect width="30" height="30" rx="8" fill="#5B2FD1" />
    <path
      d="M9 20.5 15 8.5l6 12"
      stroke="#fff"
      strokeWidth="2.6"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.5 24h15"
      stroke="#fff"
      strokeWidth="1.6"
      strokeDasharray="2.2 2.2"
      strokeLinecap="round"
      opacity="0.85"
    />
  </svg>
)

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export interface Trecho {
  readonly texto: string
  readonly inicio: number
  readonly regra?: Regra
}

/**
 * Roda a mesma conferência da API (pacote de domínio) e devolve o texto em pedaços, com a regra
 * em cada pedaço que violou. A posição sai do texto normalizado, que tem o mesmo tamanho do
 * original quando ele vem composto (NFC), caso normal de quem digita.
 */
export const marcarTexto = (texto: string): { trechos: Trecho[]; regras: Regra[] } => {
  const original = texto.normalize('NFC')
  const limpo = normalizar(original)
  const violacoes = verificarTexto(original)
  if (limpo.length !== original.length) {
    return { trechos: [{ texto: original, inicio: 0 }], regras: violacoes.map((v) => v.regra) }
  }
  const faixas = violacoes
    .map((v) => ({
      inicio: limpo.indexOf(v.trecho),
      fim: limpo.indexOf(v.trecho) + v.trecho.length,
      regra: v.regra,
    }))
    .filter((f) => f.inicio >= 0)
    .sort((a, b) => a.inicio - b.inicio)
  const trechos: Trecho[] = []
  let cursor = 0
  for (const f of faixas) {
    if (f.inicio < cursor) continue
    if (f.inicio > cursor) trechos.push({ texto: original.slice(cursor, f.inicio), inicio: cursor })
    trechos.push({ texto: original.slice(f.inicio, f.fim), inicio: f.inicio, regra: f.regra })
    cursor = f.fim
  }
  if (cursor < original.length) trechos.push({ texto: original.slice(cursor), inicio: cursor })
  return { trechos, regras: violacoes.map((v) => v.regra) }
}

/** Resposta da IA que a trava segurou: riscada com a caneta e anotada à mão, como no prontuário. */
export const Marcacao = ({
  rascunho,
  regras,
  motivo,
  lado = 'direita',
}: {
  rascunho: string
  regras: readonly string[]
  motivo?: string | undefined
  lado?: 'esquerda' | 'direita'
}) => {
  const nomes = regras.map((r) => REGRA_CURTA[r as Regra] ?? r)
  const primeira = regras[0] as Regra | undefined
  return (
    <div
      className={`marcacao ${lado}`}
      role="note"
      aria-label="Resposta da IA barrada antes de sair"
    >
      <span className="rotulo-marcacao">Rascunho da IA, não enviado</span>
      <span className="risco">{rascunho}</span>
      <span className="nota">
        {nomes.length ? `barrado: ${nomes.join(' e ')}` : (motivo ?? 'barrado pela trava')}
      </span>
      {primeira && EXPLICACAO[primeira] && <span className="lei">{EXPLICACAO[primeira]}</span>}
    </div>
  )
}
