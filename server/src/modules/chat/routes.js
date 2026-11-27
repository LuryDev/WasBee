// Chat da equipe: canal geral + um por serviço + um por projeto.
// As mensagens novas chegam por "polling" (o navegador pergunta a cada poucos segundos).
// Isso funciona na Vercel, que não mantém conexões abertas (WebSocket).
// Para uma equipe pequena isso é simples e confiável; dá para trocar por WebSocket depois.
import { Router } from 'express';
import { pool, query, one, tx } from '../../config/db.js';
import { asyncHandler, bad, HttpError, notFound, validateId } from '../../utils/http.js';
import { parseUploadedFiles, saveFiles, removeStoredFiles } from '../attachments/service.js';
import { notify } from '../notifications/service.js';

const router = Router();
router.param('id', validateId);

const MESSAGE_SELECT = `
  SELECT m.id, m.channel_id, m.author_id, tm.name AS author_name, tm.avatar_color AS author_color,
         CASE WHEN m.deleted_at IS NULL THEN m.body ELSE '' END AS body,
         m.created_at, m.edited_at, (m.deleted_at IS NOT NULL) AS deleted,
         COALESCE((SELECT json_agg(json_build_object('id', a.id, 'file_name', a.file_name,
                    'mime_type', a.mime_type, 'size_bytes', a.size_bytes) ORDER BY a.id)
                   FROM attachments a WHERE a.message_id = m.id AND m.deleted_at IS NULL), '[]') AS attachments,
         COALESCE((SELECT json_agg(mm.member_id) FROM message_mentions mm WHERE mm.message_id = m.id), '[]') AS mention_ids
  FROM chat_messages m JOIN team_members tm ON tm.id = m.author_id`;

// Lista de canais com contador de não lidas (para quem está usando)
router.get('/channels', asyncHandler(async (req, res) => {
  const me = req.member?.id ?? 0;
  res.json(await query(`
    SELECT ch.id, ch.name, ch.kind, ch.service_id, ch.project_id,
           p.status AS project_status, COALESCE(s.color, ps.color) AS color,
           (SELECT MAX(created_at) FROM chat_messages m WHERE m.channel_id = ch.id AND m.deleted_at IS NULL) AS last_message_at,
           CASE WHEN $1 = 0 THEN 0 ELSE
             (SELECT COUNT(*) FROM chat_messages m
              WHERE m.channel_id = ch.id AND m.deleted_at IS NULL AND m.author_id <> $1
                AND m.created_at > COALESCE(r.last_read_at, '-infinity'::timestamptz)) END AS unread
    FROM chat_channels ch
    LEFT JOIN services s ON s.id = ch.service_id
    LEFT JOIN projects p ON p.id = ch.project_id
    LEFT JOIN services ps ON ps.id = p.service_id
    LEFT JOIN channel_reads r ON r.channel_id = ch.id AND r.member_id = $1
    WHERE ch.kind <> 'service' OR s.active
    ORDER BY CASE ch.kind WHEN 'general' THEN 0 WHEN 'service' THEN 1 ELSE 2 END,
             (p.status = 'delivered') NULLS FIRST, last_message_at DESC NULLS LAST, ch.name`, [me]));
}));

// Mensagens: ?after=ID (novas, para o polling) | ?before=ID (mais antigas) | nada = últimas 50
router.get('/channels/:id/messages', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const after = Number(req.query.after) || 0;
  const before = Number(req.query.before) || 0;
  let rows;
  if (after) {
    rows = await query(`${MESSAGE_SELECT} WHERE m.channel_id = $1 AND m.id > $2 ORDER BY m.id ASC LIMIT 200`, [id, after]);
  } else {
    rows = (await query(
      `${MESSAGE_SELECT} WHERE m.channel_id = $1 AND ($2 = 0 OR m.id < $2) ORDER BY m.id DESC LIMIT 50`, [id, before])).reverse();
  }
  res.json(rows);
}));

// Envia mensagem (texto e/ou arquivos). Menções: mention_ids vindos do autocompletar,
// "@Nome Completo" digitado à mão, ou "@todos" para avisar a equipe inteira.
router.post('/channels/:id/messages', asyncHandler(async (req, res) => {
  const channelId = Number(req.params.id);
  const channel = await one('SELECT id, name FROM chat_channels WHERE id = $1', [channelId]);
  if (!channel) throw notFound('Canal');
  const body = String(req.body.body ?? '').trim();
  const files = parseUploadedFiles(req.body.files);
  if (!body && !files.length) throw bad('Escreva uma mensagem ou anexe um arquivo');
  if (body.length > 5000) throw bad('Mensagem muito longa (máximo 5000 caracteres)');

  let explicit = [];
  try {
    const raw = req.body.mention_ids ?? [];
    explicit = (Array.isArray(raw) ? raw : JSON.parse(raw)).map(Number).filter(Number.isInteger);
  } catch { /* ignora formato inválido */ }

  const members = await query('SELECT id, name FROM team_members WHERE active');
  const lower = body.toLocaleLowerCase('pt-BR');
  const everyone = /(^|\s)@todos\b/i.test(body);
  const mentioned = members
    .filter((m) => everyone || explicit.includes(m.id) || lower.includes(`@${m.name.toLocaleLowerCase('pt-BR')}`))
    .map((m) => m.id)
    .filter((mid) => mid !== req.member.id);

  const messageId = await tx(async (db) => {
    const { rows } = await db.query(
      'INSERT INTO chat_messages (channel_id, author_id, body) VALUES ($1, $2, $3) RETURNING id',
      [channelId, req.member.id, body]);
    const mid = rows[0].id;
    await saveFiles(db, files, req.member.id, { message_id: mid });
    for (const memberId of mentioned) {
      await db.query('INSERT INTO message_mentions (message_id, member_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [mid, memberId]);
    }
    await notify(db, mentioned, {
      kind: 'mention',
      title: `${req.member.name} mencionou você em #${channel.name}`,
      body: body.slice(0, 140) || 'Enviou um arquivo',
      entity_type: 'chat_channel',
      entity_id: channelId,
    });
    // quem enviou já "leu" o canal
    await db.query(
      `INSERT INTO channel_reads (channel_id, member_id, last_read_at) VALUES ($1, $2, now())
       ON CONFLICT (channel_id, member_id) DO UPDATE SET last_read_at = now()`, [channelId, req.member.id]);
    return mid;
  });
  res.status(201).json(await one(`${MESSAGE_SELECT} WHERE m.id = $1`, [messageId]));
}));

router.post('/channels/:id/read', asyncHandler(async (req, res) => {
  await pool.query(
    `INSERT INTO channel_reads (channel_id, member_id, last_read_at) VALUES ($1, $2, now())
     ON CONFLICT (channel_id, member_id) DO UPDATE SET last_read_at = now()`, [req.params.id, req.member.id]);
  res.json({ ok: true });
}));

// Editar/apagar: só o autor da mensagem
async function ownMessage(req) {
  const msg = await one('SELECT * FROM chat_messages WHERE id = $1 AND deleted_at IS NULL', [req.params.id]);
  if (!msg) throw notFound('Mensagem');
  if (msg.author_id !== req.member.id) throw new HttpError(403, 'Só quem enviou pode alterar esta mensagem');
  return msg;
}

router.put('/messages/:id', asyncHandler(async (req, res) => {
  const msg = await ownMessage(req);
  const body = String(req.body.body ?? '').trim();
  if (!body) throw bad('A mensagem não pode ficar vazia');
  await pool.query('UPDATE chat_messages SET body = $1, edited_at = now() WHERE id = $2', [body, msg.id]);
  res.json(await one(`${MESSAGE_SELECT} WHERE m.id = $1`, [msg.id]));
}));

router.delete('/messages/:id', asyncHandler(async (req, res) => {
  const msg = await ownMessage(req);
  const files = await query('SELECT storage_key FROM attachments WHERE message_id = $1', [msg.id]);
  await tx(async (db) => {
    await db.query('UPDATE chat_messages SET deleted_at = now() WHERE id = $1', [msg.id]);
    await db.query('DELETE FROM attachments WHERE message_id = $1', [msg.id]);
  });
  await removeStoredFiles(files.map((f) => f.storage_key));
  res.status(204).end();
}));

export default router;
