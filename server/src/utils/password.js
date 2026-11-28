// Senhas: guardadas com scrypt (embutido no Node, sem biblioteca extra). Nunca guardamos a senha em si.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { bad } from './http.js';

const scrypt = promisify(crypto.scrypt);
const N = 16384; const R = 8; const P = 1; const LEN = 64;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(password).normalize('NFKC'), salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  if (!stored) {
    // Faz o mesmo trabalho mesmo sem usuário, para não revelar pelo tempo de resposta se o usuário existe
    await scrypt('x', 'wasbee-dummy-salt', LEN, { N, r: R, p: P });
    return false;
  }
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const got = await scrypt(String(password).normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length,
    { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(got, expected);
}

// Senha temporária fácil de digitar (sem 0/O, 1/l/I): ex. "k7Rm-x4Pq-9wTe"
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function tempPassword() {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
  return `${group()}-${group()}-${group()}`;
}

export function validateNewPassword(password) {
  const p = String(password ?? '');
  if (p.length < 8) throw bad('A senha precisa ter pelo menos 8 caracteres');
  if (p.length > 200) throw bad('Senha longa demais');
  if (!/[A-Za-zÀ-ÿ]/.test(p) || !/\d/.test(p)) throw bad('Use letras e números na senha');
  return p;
}

// Usuário: minúsculas, números, ponto, hífen e sublinhado (3 a 40 caracteres)
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const IGNORE = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
export function usernameFromName(name) {
  const parts = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !IGNORE.has(w));
  if (!parts.length) return 'usuario';
  const base = parts.length === 1 ? parts[0] : `${parts[0]}.${parts[parts.length - 1]}`;
  return base.length >= 3 ? base.slice(0, 40) : `${base}.wasbee`;
}

/** Garante um usuário que ainda não existe: manuela.britto, manuela.britto2... */
export async function uniqueUsername(db, base, exceptId = null) {
  let candidate = base;
  for (let i = 2; ; i += 1) {
    const { rows } = await db.query(
      'SELECT 1 FROM team_members WHERE lower(username) = $1 AND ($2::bigint IS NULL OR id <> $2)', [candidate, exceptId]);
    if (!rows.length) return candidate;
    candidate = `${base}${i}`;
  }
}
