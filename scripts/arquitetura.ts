/**
 * Fronteiras da arquitetura, checadas no CI. Sem dependência: lê os `import` de cada arquivo.
 *
 *   packages/dominio → nada (nem pacote externo, nem outro pacote do repo, nem I/O do Node)
 *   apps/api         → dominio e bibliotecas, nunca apps/web
 *   apps/web         → dominio (tipos e regras puras) e bibliotecas, nunca apps/api
 *
 * Também falha em import circular entre arquivos.
 */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'

const RAIZ = resolve(new URL('..', import.meta.url).pathname)

interface Regra {
  readonly de: RegExp
  readonly permitido: (alvo: string) => boolean
  readonly motivo: string
}

const REGRAS: readonly Regra[] = [
  {
    de: /^packages\/dominio\/src\//,
    permitido: (a) => a.startsWith('.'),
    motivo: 'o domínio é puro: sem pacote externo, sem outro pacote do repo, sem I/O',
  },
  {
    de: /^apps\/api\//,
    permitido: (a) => !a.includes('apps/web') && a !== '@avalia/web',
    motivo: 'a API não importa o front',
  },
  {
    de: /^apps\/web\//,
    permitido: (a) => !a.includes('apps/api') && a !== '@avalia/api',
    motivo: 'o front fala com a API por HTTP, não por import',
  },
]

const listar = async (pasta: string): Promise<string[]> =>
  (await readdir(join(RAIZ, pasta), { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name))
    .map((e) => relative(RAIZ, join(e.parentPath, e.name)))
    .filter((f) => f.includes('/src/') && !f.includes('node_modules/'))

const importsDe = (codigo: string): string[] =>
  [
    ...codigo.matchAll(
      /^\s*import\s+(?!type\b)[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm,
    ),
  ]
    .map((m) => m[1] ?? m[2])
    .filter((x): x is string => x !== undefined)

const arquivos = [...(await listar('packages')), ...(await listar('apps'))]
const grafo = new Map<string, string[]>()
const violacoes: string[] = []

for (const arquivo of arquivos) {
  const imports = importsDe(await readFile(join(RAIZ, arquivo), 'utf8'))
  const regra = REGRAS.find((r) => r.de.test(arquivo))
  const locais: string[] = []
  for (const alvo of imports) {
    if (regra && !regra.permitido(alvo)) violacoes.push(`${arquivo} → ${alvo}: ${regra.motivo}`)
    if (alvo.startsWith('.')) {
      const caminho = relative(RAIZ, resolve(RAIZ, dirname(arquivo), alvo)).replace(/\.js$/, '.ts')
      if (regra && !caminho.startsWith(arquivo.split('/src/')[0] ?? '')) {
        violacoes.push(`${arquivo} → ${alvo}: import relativo saindo do próprio pacote`)
      }
      locais.push(caminho)
    }
  }
  grafo.set(arquivo, locais)
}

// Ciclos: busca em profundidade marcando quem está na pilha.
const estado = new Map<string, 'visitando' | 'feito'>()
const ciclos: string[] = []
const visitar = (no: string, pilha: string[]) => {
  estado.set(no, 'visitando')
  for (const prox of grafo.get(no) ?? []) {
    if (estado.get(prox) === 'visitando')
      ciclos.push([...pilha.slice(pilha.indexOf(prox)), prox].join(' → '))
    else if (!estado.has(prox) && grafo.has(prox)) visitar(prox, [...pilha, prox])
  }
  estado.set(no, 'feito')
}
for (const no of grafo.keys()) if (!estado.has(no)) visitar(no, [no])

for (const v of violacoes) console.error(`fronteira: ${v}`)
for (const c of ciclos) console.error(`ciclo: ${c}`)
if (violacoes.length + ciclos.length > 0) process.exit(1)
console.log(`arquitetura ok: ${arquivos.length} arquivos, nenhuma fronteira quebrada, nenhum ciclo`)
