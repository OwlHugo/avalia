import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/banco/schema.ts',
  out: './drizzle',
})
