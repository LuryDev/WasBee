// Histórico de alterações: quem mudou o quê e quando.
// É gravado pela API (e não por gatilhos do banco) porque só a API sabe quem está usando o sistema.
const ENTITY = {
  project: 'o projeto', client: 'o cliente', transaction: 'a movimentação', service: 'o serviço',
  member: 'o membro', recurring: 'a mensalidade', template: 'o modelo', prospect: 'a empresa da prospecção',
};
const FIELD_LABELS = {
  title: 'nome', client_id: 'cliente', service_id: 'serviço', executing_area_id: 'área executora',
  closed_by_id: 'quem fechou', status: 'status', start_date: 'início', deadline: 'prazo',
  value: 'valor', payment_method: 'forma de pagamento', payment_status: 'status do pagamento',
  notes: 'observações', name: 'nome', company: 'empresa', email: 'e-mail', phone: 'telefone',
  origin: 'origem', tax_id: 'CPF/CNPJ', job_title: 'cargo', active: 'ativo', owner_id: 'responsável',
  description: 'descrição', amount: 'valor', kind: 'tipo', category: 'categoria', due_date: 'vencimento',
  paid_on: 'data do pagamento', project_id: 'projeto', day_of_month: 'dia do mês', end_date: 'fim', color: 'cor',
  body: 'texto', contact_name: 'pessoa de contato', instagram: 'Instagram/site', channel: 'canal',
  contacted_on: 'data do contato', contacted_by: 'quem contatou', sample_done: 'amostra feita', sample_url: 'link da amostra', responsible_id: 'responsável',
};

/**
 * Registra uma ação. `db` pode ser o pool ou o client de uma transação.
 * - create/delete: informe `name` (nome legível) ou `summary`.
 * - update: informe `before`, `after` e `fields` (campos que o usuário tentou alterar);
 *   só o que realmente mudou entra em `changes`. Se nada mudou, não grava nada.
 */
export async function audit(db, req, { action, entity, id, name, summary, before, after, fields }) {
  let changes = null;
  if (action === 'update' && (before || after)) {
    changes = {};
    for (const k of fields ?? Object.keys(after ?? {})) {
      if (String(before?.[k] ?? '') !== String(after?.[k] ?? '')) {
        changes[k] = { from: before?.[k] ?? null, to: after?.[k] ?? null };
      }
    }
    if (!Object.keys(changes).length) return;
  }
  if (!summary) {
    const verb = { create: 'Criou', update: 'Editou', delete: 'Excluiu' }[action];
    const what = `${ENTITY[entity] ?? entity}${name ? ` "${name}"` : ''}`;
    const fieldsTxt = changes ? ` (${Object.keys(changes).map((k) => FIELD_LABELS[k] ?? k).join(', ')})` : '';
    summary = `${verb} ${what}${fieldsTxt}`;
  }
  await db.query(
    `INSERT INTO audit_log (member_id, member_name, action, entity_type, entity_id, summary, changes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [req.member?.id ?? null, req.member?.name ?? null, action, entity, id ?? null, summary, changes ? JSON.stringify(changes) : null],
  );
}
