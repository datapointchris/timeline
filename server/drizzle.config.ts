import { defineConfig } from 'drizzle-kit'

// `drizzle-kit generate` reads the schema and writes the next migration, and needs no database. Nothing here
// names one, so `drizzle-kit push`, which would build tables without the journal the migrate Job reads, has
// nowhere to write.
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './migrations',
  dialect: 'postgresql',
})
