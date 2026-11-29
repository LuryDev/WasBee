// Rótulos e formatação. Os códigos (quote, paid...) são os mesmos da API (server/src/utils/constants.js).
export const PROJECT_STATUS = {
  quote: 'Orçamento', approved: 'Aprovado', in_progress: 'Em andamento',
  in_review: 'Em revisão', delivered: 'Entregue', paused: 'Pausado',
};
export const STATUS_ORDER = Object.keys(PROJECT_STATUS);
export const STATUS_TONE = { quote: '', approved: 'blue', in_progress: 'blue', in_review: 'yellow', delivered: 'green', paused: 'dark' };

export const PAYMENT_STATUS = { pending: 'Pendente', partial: 'Parcial', paid: 'Pago' };
export const PAYMENT_TONE = { pending: 'yellow', partial: 'blue', paid: 'green' };
export const PAYMENT_METHOD = {
  pix: 'Pix', boleto: 'Boleto', credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito',
  bank_transfer: 'Transferência', cash: 'Dinheiro', other: 'Outro',
};
export const TX_KIND = { income: 'Entrada', investment: 'Investimento', expense: 'Despesa' };
export const TX_STATUS = { pending: 'Pendente', paid: 'Pago' };
export const DOC_KIND = { quote: 'Orçamento', contract: 'Contrato' };
export const DOC_STATUS = { draft: 'Rascunho', sent: 'Enviado', signed: 'Assinado' };
export const ENTITY_LABEL = {
  project: 'Projeto', client: 'Cliente', transaction: 'Financeiro', service: 'Serviço',
  member: 'Equipe', recurring: 'Mensalidade', template: 'Modelo', prospect: 'Prospecção',
};
export const PROSPECT_STATUS = { waiting: 'Esperando resposta', accepted: 'Serviço aceito', declined: 'Serviço recusado' };
export const PROSPECT_TONE = { waiting: 'yellow', accepted: 'green', declined: 'red' };

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (n) => money.format(Number(n) || 0);
// Versão curta para eixos de gráfico: R$ 1,2 mil
export const brlShort = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e6) return `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (Math.abs(v) >= 1e4) return `R$ ${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
};

// Datas 'AAAA-MM-DD' (sem fuso)
export const brDate = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
export const brDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
// "há 5 min", "há 3 h", "há 2 dias"; mais de uma semana mostra a data
export const tempoAtras = (segundos, iso) => {
  if (segundos == null) return null;
  if (segundos < 90) return 'há menos de 2 min';
  if (segundos < 3600) return `há ${Math.round(segundos / 60)} min`;
  if (segundos < 86400) { const h = Math.round(segundos / 3600); return `há ${h} h`; }
  const d = Math.round(segundos / 86400);
  if (d <= 7) return d === 1 ? 'ontem' : `há ${d} dias`;
  return `em ${brDateTime(iso)}`;
};
export const brTime = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const isoDate = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const today = () => isoDate(new Date());
export const addDays = (s, n) => {
  const d = new Date(`${s}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};
export const daysUntil = (s) => Math.round((new Date(`${s}T12:00:00`) - new Date(`${today()}T12:00:00`)) / 86400000);
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MONTHS_FULL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const monthLabel = (ym) => {
  const [y, m] = ym.split('-');
  return `${MONTHS[Number(m) - 1]}/${y.slice(2)}`;
};
export const deadlineText = (s) => {
  if (!s) return 'Sem prazo';
  const d = daysUntil(s);
  if (d < 0) return `Atrasado ${-d} dia${d === -1 ? '' : 's'}`;
  if (d === 0) return 'Vence hoje';
  if (d === 1) return 'Amanhã';
  return `Em ${d} dias`;
};
export const deadlineTone = (s, status) => {
  if (!s || status === 'delivered' || status === 'paused') return '';
  const d = daysUntil(s);
  return d < 0 ? 'red' : d <= 3 ? 'yellow' : '';
};
export const fileSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');

// Converte objeto em ?a=1&b=2 ignorando vazios
export const qs = (obj) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => { if (v !== '' && v !== null && v !== undefined && v !== false) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Cores dos gráficos: 8 posições fixas. A cor segue o SERVIÇO (pela ordem de cadastro), nunca o ranking.
export const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)',
  'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)'];
export const OTHER_COLOR = 'var(--chart-other)';
