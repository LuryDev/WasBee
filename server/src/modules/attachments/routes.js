// Envio (passo 1: pedir link), abertura/download e exclusão de anexos.
import path from 'node:path';
import express, { Router } from 'express';
import { one, pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import {
  createUploadTarget, driver, ensureBucketOnce, localPath, newStorageKey, signedDownloadUrl, writeLocal,
} from '../../config/storage.js';
import { asyncHandler, bad, notFound, validateId } from '../../utils/http.js';
import { audit } from '../../utils/audit.js';
import { removeStoredFiles } from './service.js';

const router = Router();
router.param('id', validateId);

// Só estes tipos podem abrir "dentro" do navegador; o resto sempre baixa.
const INLINE = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
};

/**
 * Passo 1 do envio: o navegador informa nome e tamanho e recebe um link para enviar o arquivo.
 * Passo 2: o navegador envia o arquivo para esse link.
 * Passo 3: o navegador chama a rota do projeto/cliente/chat com { files: [...] } para registrar.
 */
router.post('/uploads/sign', asyncHandler(async (req, res) => {
  const fileName = String(req.body?.file_name ?? '').trim();
  const size = Number(req.body?.size_bytes);
  if (!fileName) throw bad('Nome do arquivo é obrigatório');
  if (!Number.isFinite(size) || size <= 0) throw bad('Arquivo vazio');
  if (size > env.maxUploadMb * 1024 * 1024) throw bad(`Arquivo maior que ${env.maxUploadMb} MB`);
  const storageKey = newStorageKey(fileName);
  await ensureBucketOnce();
  const target = await createUploadTarget(storageKey);
  res.json({ storage_key: storageKey, ...target });
}));

// Só existe no modo "local" (seu computador): recebe o arquivo e grava na pasta server/uploads
router.put('/uploads/local/:month/:name',
  express.raw({ type: () => true, limit: `${env.maxUploadMb}mb` }),
  asyncHandler(async (req, res) => {
    if (driver !== 'local') throw bad('Envio local desativado (o sistema está usando o Supabase Storage)');
    await writeLocal(`${req.params.month}/${req.params.name}`, req.body);
    res.json({ ok: true });
  }));

router.get('/:id/download', asyncHandler(async (req, res) => {
  const a = await one('SELECT file_name, storage_key FROM attachments WHERE id = $1', [req.params.id]);
  if (!a) throw notFound('Anexo');
  const inlineType = INLINE[path.extname(a.storage_key).toLowerCase()];
  const inline = req.query.inline === '1' && !!inlineType;

  if (driver === 'supabase') {
    // Link temporário do Supabase (expira em 5 minutos). O arquivo não passa pela Vercel.
    return res.redirect(302, await signedDownloadUrl(a.storage_key, a.file_name, inline));
  }
  const abs = localPath(a.storage_key);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (inline) {
    res.setHeader('Content-Type', inlineType);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(a.file_name)}`);
    return res.sendFile(abs);
  }
  res.download(abs, a.file_name);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const a = await one('SELECT * FROM attachments WHERE id = $1', [req.params.id]);
  if (!a) throw notFound('Anexo');
  await pool.query('DELETE FROM attachments WHERE id = $1', [a.id]);
  await removeStoredFiles([a.storage_key]);
  const entity = a.project_id ? ['project', a.project_id] : a.client_id ? ['client', a.client_id] : null;
  if (entity) {
    await audit(pool, req, { action: 'delete', entity: entity[0], id: entity[1], summary: `Removeu o anexo "${a.file_name}"` });
  }
  res.status(204).end();
}));

export default router;
