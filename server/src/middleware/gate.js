// "Senha da equipe" (OPCIONAL). Enquanto não existe login, é a única barreira contra
// estranhos quando o sistema está online. Só liga se TEAM_PASSWORD estiver no .env.
// Funciona com cookie, então links de download e imagens também ficam protegidos.
import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/http.js';

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const token = () => crypto.createHmac('sha256', env.teamPassword).update('wasbee-gate-v1').digest('hex');

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}
const hasAccess = (req) => {
  if (!env.teamPassword) return true;
  const got = readCookie(req, 'wasbee_gate') || '';
  return got.length === token().length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(token()));
};

// Bloqueia a API inteira (exceto /api/gate e /api/health) quando a senha está ligada
export function requireGate(req, res, next) {
  if (hasAccess(req)) return next();
  res.status(401).json({ error: 'Acesso restrito. Informe a senha da equipe.', gate: true });
}

// Limite simples de tentativas por IP (10 erros / 15 min)
const fails = new Map();
export const gateRouter = Router();

gateRouter.get('/status', (req, res) => res.json({ enabled: !!env.teamPassword, ok: hasAccess(req) }));

gateRouter.post('/', asyncHandler(async (req, res) => {
  if (!env.teamPassword) return res.json({ ok: true });
  const ip = req.ip;
  const rec = fails.get(ip) ?? { n: 0, until: 0 };
  if (rec.n >= 10 && Date.now() < rec.until) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });

  const ok = crypto.timingSafeEqual(sha(req.body?.password ?? ''), sha(env.teamPassword));
  if (!ok) {
    fails.set(ip, { n: rec.n + 1, until: Date.now() + 15 * 60 * 1000 });
    return res.status(401).json({ error: 'Senha incorreta' });
  }
  fails.delete(ip);
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `wasbee_gate=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`);
  res.json({ ok: true });
}));
