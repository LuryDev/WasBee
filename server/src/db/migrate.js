// Atualizações do banco (database/migrations/*.sql), aplicadas SOZINHAS pelo sistema:
// na primeira chamada de cada servidor/função, ele confere e aplica o que faltar.
// Assim ninguém precisa rodar comando no terminal. Um "lock" no banco evita que duas
// funções da Vercel apliquem a mesma atualização ao mesmo tempo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../database/migrations');

export async function runMigrations(pool, log = console.log) {
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await pool.query('ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY');
  } catch (err) {
    if (!['23505', '42P07'].includes(err.code)) throw err; // outra função criou ao mesmo tempo
  }
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : [];
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  for (const file of files) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(424242)');
      const again = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
      if (!again.rows.length) {
        await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        log(`Atualização do banco aplicada: ${file}`);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`Falha na atualização ${file}: ${err.message}`);
    } finally {
      client.release();
    }
  }
}

// Usado pelo app: roda uma vez por servidor/função e guarda o resultado
let ready = null;
export function ensureMigrated(pool) {
  if (!ready) ready = runMigrations(pool).catch((err) => { ready = null; throw err; });
  return ready;
}
