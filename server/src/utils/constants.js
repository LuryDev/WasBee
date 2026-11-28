// Listas e rótulos usados na API. Se mudar algo aqui, espelhe em client/src/utils/format.js.
export const PROJECT_STATUS = {
  quote: 'Orçamento',
  approved: 'Aprovado',
  in_progress: 'Em andamento',
  in_review: 'Em revisão',
  delivered: 'Entregue',
  paused: 'Pausado',
};
export const PAYMENT_STATUS = { pending: 'Pendente', partial: 'Parcial', paid: 'Pago' };
export const PAYMENT_METHOD = {
  pix: 'Pix', boleto: 'Boleto', credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito',
  bank_transfer: 'Transferência', cash: 'Dinheiro', other: 'Outro',
};
export const TX_KIND = { income: 'Entrada', investment: 'Investimento', expense: 'Despesa' };
export const TX_STATUS = { pending: 'Pendente', paid: 'Pago' };
export const DOC_KIND = { quote: 'Orçamento', contract: 'Contrato' };
export const DOC_STATUS = { draft: 'Rascunho', sent: 'Enviado', signed: 'Assinado' };
export const AVATAR_COLORS = ['#032D3D', '#0B0041', '#C2261E', '#B45309', '#0E5A6E', '#4B2FA0', '#8A3B12', '#1F5F6B']; // tons da marca, todos com texto branco legível
