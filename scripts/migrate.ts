import { getDb } from '../src/server/db/client';

/** Applies pending migrations to the configured database (DATABASE_URL, or the embedded one in DATA_DIR). */
async function main() {
  const db = await getDb(); // opening the database runs the migrations
  const rows = await db.query<{ version: number; name: string }>('SELECT version, name FROM schema_migrations ORDER BY version');
  console.warn(`Database is up to date. Applied migrations: ${rows.map((r) => `${r.version}_${r.name}`).join(', ')}`);
  await db.close();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
