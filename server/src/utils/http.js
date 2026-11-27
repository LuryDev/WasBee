// Erros padronizados + validadores simples de entrada.
// Cada validador devolve uma função (valor) => valor limpo, ou lança erro 400 com mensagem em português.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const bad = (msg) => new HttpError(400, msg);
export const notFound = (what = 'Registro') => new HttpError(404, `${what} não encontrado`);

// Faz erros de funções async caírem no errorHandler
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Para router.param('id', validateId): garante que o :id da URL é número
export const validateId = (req, res, next, value) =>
  /^\d+$/.test(value) ? next() : next(bad('ID inválido'));

const empty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

export const optText = (v) => (empty(v) ? null : String(v).trim());
export const reqText = (label) => (v) => {
  if (empty(v)) throw bad(`${label} é obrigatório`);
  return String(v).trim();
};
export const optId = (label = 'Referência') => (v) => {
  if (empty(v)) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw bad(`${label} inválido`);
  return n;
};
export const reqId = (label) => (v) => {
  const n = optId(label)(v);
  if (n === null) throw bad(`${label} é obrigatório`);
  return n;
};
export const optMoney = (label = 'Valor') => (v) => {
  if (empty(v)) return null;
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) throw bad(`${label} inválido`);
  return Math.round(n * 100) / 100;
};
export const reqMoney = (label) => (v) => {
  const n = optMoney(label)(v);
  if (n === null) throw bad(`${label} é obrigatório`);
  return n;
};
export const optDate = (label = 'Data') => (v) => {
  if (empty(v)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw bad(`${label} inválida`);
  return String(v);
};
export const optOneOf = (list, label) => (v) => {
  if (empty(v)) return null;
  if (!list.includes(v)) throw bad(`${label} inválido`);
  return v;
};
export const bool = (v) => v === true || v === 'true' || v === 1 || v === '1';
export const optBool = (v) => (v === undefined || v === null || v === '' ? null : bool(v));
export const optInt = (min, max, label) => (v) => {
  if (empty(v)) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${label} deve estar entre ${min} e ${max}`);
  return n;
};
