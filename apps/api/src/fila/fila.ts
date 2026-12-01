import { and, asc, eq, lte } from 'drizzle-orm'
import { type TipoTarefa, tarefas } from '../banco/schema.ts'
import type { Deps, Executor } from '../deps.ts'

export interface NovaTarefa {
  readonly clinicaId: string
  readonly tipo: TipoTarefa
  readonly payload: Record<string, unknown>
  readonly chave: string
  readonly executarEm: Date
}

/** Enfileira dentro da transação de quem pediu; chave repetida é ignorada (idempotente). */
export const enfileirar = async (db: Executor, t: NovaTarefa): Promise<void> => {
  await db
    .insert(tarefas)
    .values({
      clinicaId: t.clinicaId,
      tipo: t.tipo,
      payload: t.payload,
      chave: t.chave,
      executarEm: t.executarEm,
    })
    .onConflictDoNothing({ target: tarefas.chave })
}

type Tarefa = typeof tarefas.$inferSelect
export type Manipulador = (deps: Deps, tarefa: Tarefa) => Promise<void>

const MAX_TENTATIVAS = 5

/** Espera antes da próxima tentativa: 1, 2, 4, 8 minutos. */
const esperaAposFalha = (tentativas: number): number => 2 ** (tentativas - 1) * 60_000

/**
 * Pega as tarefas vencidas e roda uma a uma. Falha volta para a fila com espera crescente; depois
 * de 5 tentativas fica como "falhou" para alguém olhar (aparece no painel).
 */
export const processarFila = async (
  deps: Deps,
  manipuladores: Readonly<Record<TipoTarefa, Manipulador>>,
  limite = 20,
): Promise<{ feitas: number; falhas: number }> => {
  const agora = deps.relogio()
  const vencidas = await deps.db
    .select()
    .from(tarefas)
    .where(and(eq(tarefas.status, 'pendente'), lte(tarefas.executarEm, agora)))
    .orderBy(asc(tarefas.executarEm))
    .limit(limite)
  let feitas = 0
  let falhas = 0
  for (const tarefa of vencidas) {
    try {
      await manipuladores[tarefa.tipo](deps, tarefa)
      await deps.db.update(tarefas).set({ status: 'feita' }).where(eq(tarefas.id, tarefa.id))
      feitas++
    } catch (erro) {
      falhas++
      const tentativas = tarefa.tentativas + 1
      await deps.db
        .update(tarefas)
        .set({
          tentativas,
          erro: erro instanceof Error ? erro.message : String(erro),
          status: tentativas >= MAX_TENTATIVAS ? 'falhou' : 'pendente',
          executarEm: new Date(agora.getTime() + esperaAposFalha(tentativas)),
        })
        .where(eq(tarefas.id, tarefa.id))
    }
  }
  return { feitas, falhas }
}
