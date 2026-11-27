// Formatação de moeda e datas (usada em contratos, PDF, notificações).
import { env } from '../config/env.js';

export const brl = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(n) || 0);
export const brDate = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
// Data de hoje (AAAA-MM-DD) no horário de Brasília
export const todayBR = () => new Intl.DateTimeFormat('en-CA', { timeZone: env.timezone }).format(new Date());
// Escapa % e _ para usar o texto digitado dentro de um ILIKE
export const like = (q) => `%${String(q).trim().replace(/[\\%_]/g, '\\$&')}%`;
export const slugify = (s) =>
  String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'servico';

// Soma meses a uma data 'AAAA-MM-DD' sem estourar o fim do mês (31/01 + 1 mês = 28/02)
export function addMonths(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
