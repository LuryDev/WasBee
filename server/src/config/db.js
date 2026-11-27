// Conexão com o PostgreSQL + pequenos atalhos de consulta.
import pg from 'pg';
import { env } from './env.js';

// DATE volta como texto 'AAAA-MM-DD' (evita bagunça de fuso horário).
pg.types.setTypeParser(1082, (v) => v);
// NUMERIC (dinheiro) e BIGINT (ids, contagens) voltam como número normal do JS.
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
  // Na Vercel cada função abre poucas conexões (pode haver várias funções ao mesmo tempo);
  // no computador, 5 sobram para uma equipe pequena.
  max: env.serverless ? 3 : 5,
  idleTimeoutMillis: env.serverless ? 5000 : 30000,
  connectionTimeoutMillis: 10000,
});
pool.on('error', (err) => console.error('Erro inesperado no Postgres:', err.message));

// "Hoje" no horário de Brasília, calculado no próprio SQL.
// (Não depende da configuração de fuso do servidor nem do pooler do banco.)
export const TODAY_SQL = `(now() AT TIME ZONE '${env.timezone}')::date`;

// db = pool ou um client de transação; padrão é o pool.
export const query = async (sql, params = [], db = pool) => (await db.query(sql, params)).rows;
export const one = async (sql, params = [], db = pool) => (await db.query(sql, params)).rows[0] ?? null;

// Executa várias operações como uma só: se uma falhar, nenhuma é salva.
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
