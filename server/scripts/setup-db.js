// npm run db:setup
// Cria as tabelas (schema.sql), os dados iniciais (seed.sql) e o bucket de anexos SÓ se ainda não existirem.
// Também aplica as atualizações de database/migrations (ex.: login).
// Pode rodar quantas vezes quiser: o que já estiver pronto não é refeito.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/config/db.js';
import { ensureBucket, driver } from '../src/config/storage.js';
import { env } from '../src/config/env.js';
import { runMigrations } from './migrate.js';

const dbDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database');
const read = (f) => fs.readFileSync(path.join(dbDir, f), 'utf8');

try {
  const { rows } = await pool.query(`SELECT to_regclass('public.services') AS t`);
  if (!rows[0].t) {
    console.log('Criando tabelas (schema.sql)...');
    await pool.query(read('schema.sql'));
  } else {
    console.log('Tabelas já existem. Pulando schema.sql.');
  }
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM services');
  if (n === 0) {
    console.log('Inserindo dados iniciais (seed.sql)...');
    await pool.query(read('seed.sql'));
  } else {
    console.log('Dados iniciais já existem. Pulando seed.sql.');
  }
  await runMigrations(pool);
  console.log('Banco pronto!');

  // Pasta (bucket) privada dos anexos no Supabase Storage
  if (driver === 'supabase') {
    const r = await ensureBucket();
    console.log(r === 'created' ? `Bucket "${env.storageBucket}" criado no Supabase Storage.` : `Bucket "${env.storageBucket}" já existe.`);
  } else {
    console.log('Anexos: usando a pasta local server/uploads (configure SUPABASE_URL e SUPABASE_SECRET_KEY para usar o Supabase Storage).');
  }
} catch (err) {
  console.error('Erro ao preparar o banco:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
