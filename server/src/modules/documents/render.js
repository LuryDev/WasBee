// Preenche um modelo trocando {{variavel}} pelos dados do projeto.
import { one } from '../../config/db.js';
import { env } from '../../config/env.js';
import { brl, brDate, todayBR } from '../../utils/format.js';
import { PAYMENT_METHOD } from '../../utils/constants.js';

// Lista exibida na tela de modelos, para a equipe saber o que pode usar
export const VARIABLES = {
  'company.name': 'Nome da empresa',
  'client.name': 'Nome do cliente',
  'client.company': 'Empresa do cliente',
  'client.tax_id': 'CPF/CNPJ do cliente',
  'client.email': 'E-mail do cliente',
  'client.phone': 'Telefone do cliente',
  'project.title': 'Nome do projeto',
  'project.value': 'Valor do projeto (R$)',
  'project.deadline': 'Prazo de entrega',
  'project.start_date': 'Data de início',
  'project.payment_method': 'Forma de pagamento',
  'project.notes': 'Observações do projeto',
  'service.name': 'Serviço solicitado',
  'member.name': 'Quem está gerando o documento',
  today: 'Data de hoje',
};

export async function buildContext(projectId, member) {
  const p = await one(
    `SELECT p.*, c.name AS c_name, c.company AS c_company, c.tax_id AS c_tax_id, c.email AS c_email, c.phone AS c_phone,
            s.name AS s_name
     FROM projects p JOIN clients c ON c.id = p.client_id JOIN services s ON s.id = p.service_id
     WHERE p.id = $1`, [projectId]);
  if (!p) return null;
  return {
    'company.name': env.companyName,
    'client.name': p.c_name,
    'client.company': p.c_company ?? '',
    'client.tax_id': p.c_tax_id ?? '',
    'client.email': p.c_email ?? '',
    'client.phone': p.c_phone ?? '',
    'project.title': p.title,
    'project.value': brl(p.value),
    'project.deadline': brDate(p.deadline) || 'a combinar',
    'project.start_date': brDate(p.start_date) || 'a combinar',
    'project.payment_method': PAYMENT_METHOD[p.payment_method] ?? 'a combinar',
    'project.notes': p.notes ?? '',
    'service.name': p.s_name,
    'member.name': member?.name ?? '',
    today: brDate(todayBR()),
  };
}

export const renderTemplate = (body, ctx) =>
  body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key) => (key in ctx ? String(ctx[key]) : match));
