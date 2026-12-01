import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { sql } from 'drizzle-orm'
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres'
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle as drizzleLite } from 'drizzle-orm/pglite'
import { migrate as migrateLite } from 'drizzle-orm/pglite/migrator'
import pg from 'pg'
import * as schema from './schema.ts'

export type Banco = PgDatabase<PgQueryResultHKT, typeof schema>

const MIGRATIONS = join(import.meta.dirname, '../../drizzle')

/**
 * Com `url`, Postgres de verdade (produção). Sem ela, PGlite (o Postgres 17 em WASM): mesmo SQL
 * e mesmas migrations, sem container, para testes e demo local. `pasta` guarda o PGlite em disco.
 */
export const abrirBanco = async (
  opcoes: { url?: string | undefined; pasta?: string | undefined } = {},
): Promise<Banco> => {
  if (opcoes.url) {
    const db = drizzlePg(new pg.Pool({ connectionString: opcoes.url, max: 5 }), { schema })
    await migratePg(db, { migrationsFolder: MIGRATIONS })
    return db
  }
  const db = drizzleLite(new PGlite(opcoes.pasta), { schema })
  await migrateLite(db, { migrationsFolder: MIGRATIONS })
  return db
}

/** Só na demo: volta o banco ao zero antes de semear de novo. */
export const zerarBanco = async (db: Banco): Promise<void> => {
  await db.execute(sql`TRUNCATE tarefas, mensagens, consultas, posts, leads, clinicas CASCADE`)
}
