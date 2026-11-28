// Onde os anexos ficam guardados.
//  * "supabase": Supabase Storage (bucket privado). Usado na Vercel, que não tem disco.
//    O navegador envia o arquivo DIRETO para o Supabase com um link assinado
//    (a Vercel aceita no máximo 4,5 MB por requisição, então o arquivo não passa por ela).
//  * "local": pasta no seu computador (server/uploads). Só para desenvolvimento.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from './env.js';
import { bad, HttpError } from '../utils/http.js';

export const driver = env.supabaseUrl && env.supabaseKey ? 'supabase' : 'local';

// Tipos aceitos (SVG e HTML ficam de fora de propósito: podem executar script)
export const ALLOWED_EXT = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.txt', '.csv', '.zip',
]);
// Formato das chaves que nós mesmos geramos: 2026-11/<uuid>.pdf
export const KEY_PATTERN = /^\d{4}-\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/;

export function newStorageKey(fileName) {
  const ext = path.extname(String(fileName)).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) throw bad(`Tipo de arquivo não permitido (${ext || 'sem extensão'})`);
  return `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}${ext}`;
}

// ---------------- Supabase Storage (API REST) ----------------
const base = () => `${env.supabaseUrl}/storage/v1`;
function headers(extra = {}) {
  const h = { apikey: env.supabaseKey, ...extra };
  // Chave antiga (JWT "service_role") também vai no Authorization; a chave nova (sb_secret_...) só no apikey
  if (env.supabaseKey.startsWith('eyJ')) h.Authorization = `Bearer ${env.supabaseKey}`;
  return h;
}
async function supa(method, url, body) {
  const res = await fetch(`${base()}${url}`, {
    method,
    headers: headers(body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('[storage]', method, url, res.status, data);
    throw new HttpError(502, 'Não foi possível acessar o armazenamento de arquivos (Supabase Storage).');
  }
  return data;
}

/** Link para o navegador enviar o arquivo. */
export async function createUploadTarget(storageKey) {
  if (driver === 'supabase') {
    const data = await supa('POST', `/object/upload/sign/${env.storageBucket}/${storageKey}`);
    return { driver, upload_url: `${base()}${data.url}` };
  }
  return { driver, upload_url: `/api/attachments/uploads/local/${storageKey}` };
}

/** Link temporário (5 min) para abrir/baixar. Local: null (a API entrega o arquivo). */
export async function signedDownloadUrl(storageKey, fileName, inline) {
  if (driver !== 'supabase') return null;
  const data = await supa('POST', `/object/sign/${env.storageBucket}/${storageKey}`, { expiresIn: 300 });
  const url = `${base()}${data.signedURL ?? data.signedUrl}`;
  return inline ? url : `${url}&download=${encodeURIComponent(fileName)}`;
}

export async function removeObjects(keys = []) {
  const list = keys.filter(Boolean);
  if (!list.length) return;
  try {
    if (driver === 'supabase') {
      await supa('DELETE', `/object/${env.storageBucket}`, { prefixes: list });
    } else {
      await Promise.all(list.map((k) => fs.unlink(localPath(k)).catch(() => {})));
    }
  } catch (err) {
    console.error('[storage] falha ao apagar arquivos:', err.message); // não impede a exclusão no sistema
  }
}

// Garante o bucket uma vez por servidor/função (assim não precisa rodar comando nenhum)
let bucketReady = null;
export function ensureBucketOnce() {
  if (driver !== 'supabase') return Promise.resolve('local');
  if (!bucketReady) bucketReady = ensureBucket().catch((err) => { bucketReady = null; throw err; });
  return bucketReady;
}

/** Cria o bucket privado se ainda não existir. */
export async function ensureBucket() {
  if (driver !== 'supabase') return 'local';
  const res = await fetch(`${base()}/bucket/${env.storageBucket}`, { headers: headers() });
  if (res.ok) return 'exists';
  await supa('POST', '/bucket', {
    id: env.storageBucket, name: env.storageBucket, public: false,
    file_size_limit: env.maxUploadMb * 1024 * 1024,
  });
  return 'created';
}

// ---------------- Pasta local (desenvolvimento) ----------------
export function localPath(storageKey) {
  if (!KEY_PATTERN.test(storageKey)) throw bad('Arquivo inválido');
  const abs = path.resolve(env.uploadDir, storageKey);
  if (!abs.startsWith(env.uploadDir + path.sep)) throw bad('Caminho de arquivo inválido');
  return abs;
}
export async function writeLocal(storageKey, buffer) {
  const abs = localPath(storageKey);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buffer);
}
