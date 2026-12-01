import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import * as schema from './schema.ts'

/**
 * Postgres via PGlite (Postgres 17 compilado para WASM): mesmo SQL e mesmas migrations do
 * Postgres de produção, sem precisar subir container para rodar a demo e os testes.
 * Sem `pasta` o banco fica em memória (testes).
 */
export const abrirBanco = async (pasta?: string) => {
  const cliente = new PGlite(pasta)
  const db = drizzle(cliente, { schema })
  await migrate(db, { migrationsFolder: join(import.meta.dirname, '../../drizzle') })
  return db
}

export type Banco = Awaited<ReturnType<typeof abrirBanco>>
