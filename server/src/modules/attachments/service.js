// Registro dos anexos no banco. O arquivo em si já foi enviado pelo navegador
// (para o Supabase Storage ou para a pasta local) antes desta etapa.
import path from 'node:path';
import { ALLOWED_EXT, KEY_PATTERN, removeObjects } from '../../config/storage.js';
import { env } from '../../config/env.js';
import { bad } from '../../utils/http.js';

/** Valida a lista "files" que vem do navegador: [{ storage_key, file_name, mime_type, size_bytes }] */
export function parseUploadedFiles(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > 10) throw bad('Lista de arquivos inválida (máximo 10 por vez)');
  return list.map((f) => {
    const key = String(f?.storage_key ?? '');
    const name = String(f?.file_name ?? '').trim().slice(0, 255);
    const size = Number(f?.size_bytes);
    if (!KEY_PATTERN.test(key) || !name) throw bad('Arquivo inválido');
    if (!ALLOWED_EXT.has(path.extname(name).toLowerCase())) throw bad(`Tipo de arquivo não permitido (${name})`);
    if (!Number.isFinite(size) || size < 0 || size > env.maxUploadMb * 1024 * 1024) throw bad(`Arquivo maior que ${env.maxUploadMb} MB`);
    return { storage_key: key, file_name: name, mime_type: f.mime_type ? String(f.mime_type).slice(0, 120) : null, size_bytes: size };
  });
}

/**
 * Grava os anexos já enviados. target = { project_id | client_id | message_id | transaction_id: id }
 */
export async function saveFiles(db, files = [], memberId, target) {
  const saved = [];
  const [col, id] = Object.entries(target)[0];
  for (const f of files) {
    const { rows } = await db.query(
      `INSERT INTO attachments (file_name, mime_type, size_bytes, storage_key, uploaded_by_id, ${col})
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, file_name, mime_type, size_bytes, created_at`,
      [f.file_name, f.mime_type, f.size_bytes, f.storage_key, memberId ?? null, id],
    );
    saved.push(rows[0]);
  }
  return saved;
}

export const removeStoredFiles = (keys) => removeObjects(keys);
