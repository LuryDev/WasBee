// Formulários (em janelas) de cliente, projeto, movimentação financeira e mensalidade.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import {
  PAYMENT_METHOD, PAYMENT_STATUS, PROJECT_STATUS, TX_KIND, TX_STATUS, today,
} from '../utils/format';
import { AttachmentsPanel } from './Attachments';
import { Field, Modal } from './ui';

// Guarda o formulário e devolve um "set" por campo
function useForm(initial) {
  const [form, setForm] = useState(initial);
  const bind = (key) => ({
    value: form[key] ?? '',
    onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return [form, setForm, bind];
}

function SaveFooter({ onClose, busy, label = 'Salvar', formId }) {
  return (
    <>
      <button type="button" className="btn" onClick={onClose}>Cancelar</button>
      <button type="submit" form={formId} className="btn primary" disabled={busy}>{busy ? 'Salvando...' : label}</button>
    </>
  );
}

// ---------------- Cliente ----------------
export function ClientForm({ client, onClose, onSaved }) {
  const { toast, toastError } = useApp();
  const [form, , bind] = useForm({ name: '', company: '', email: '', phone: '', tax_id: '', origin: '', notes: '', ...client });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fields = ['name', 'company', 'email', 'phone', 'tax_id', 'origin', 'notes'];
      const body = Object.fromEntries(fields.map((k) => [k, form[k]]));
      const saved = client?.id ? await api.put(`/clients/${client.id}`, body) : await api.post('/clients', body);
      toast(client?.id ? 'Cliente atualizado' : 'Cliente cadastrado');
      onSaved?.(saved);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  return (
    <Modal title={client?.id ? 'Editar cliente' : 'Novo cliente'} onClose={onClose} footer={<SaveFooter onClose={onClose} busy={busy} formId="client-form" />}>
      <form id="client-form" className="form-grid" onSubmit={submit}>
        <Field label="Nome *" full><input type="text" required autoFocus {...bind('name')} /></Field>
        <Field label="Empresa"><input type="text" {...bind('company')} /></Field>
        <Field label="CPF/CNPJ"><input type="text" {...bind('tax_id')} /></Field>
        <Field label="E-mail"><input type="email" {...bind('email')} /></Field>
        <Field label="Telefone / WhatsApp"><input type="tel" {...bind('phone')} /></Field>
        <Field label="Origem" full hint="De onde o cliente veio">
          <input type="text" list="origins" placeholder="Instagram, indicação, Google..." {...bind('origin')} />
          <datalist id="origins">
            {['Instagram', 'Indicação', 'WhatsApp', 'Google', 'Site', 'LinkedIn', 'Prospecção ativa', 'Cliente antigo'].map((o) => <option key={o} value={o} />)}
          </datalist>
        </Field>
        <Field label="Observações" full><textarea {...bind('notes')} /></Field>
      </form>
    </Modal>
  );
}

// ---------------- Projeto ----------------
export function ProjectForm({ project, defaults = {}, onClose, onSaved }) {
  const { activeServices, activeMembers, member, toast, toastError } = useApp();
  const [clients, setClients] = useState([]);
  const [newClient, setNewClient] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm, bind] = useForm({
    title: '', client_id: '', service_id: '', executing_area_id: '', closed_by_id: member?.id ?? '',
    status: 'quote', start_date: '', deadline: '', value: '', payment_method: '', payment_status: 'pending', notes: '',
    ...defaults, ...project,
  });
  useEffect(() => { api.get('/clients').then(setClients).catch(toastError); }, [toastError]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fields = ['title', 'client_id', 'service_id', 'executing_area_id', 'closed_by_id', 'status', 'start_date',
        'deadline', 'value', 'payment_method', 'payment_status', 'notes'];
      const body = Object.fromEntries(fields.map((k) => [k, form[k]]));
      const saved = project?.id ? await api.put(`/projects/${project.id}`, body) : await api.post('/projects', body);
      toast(project?.id ? 'Projeto atualizado' : 'Projeto criado');
      onSaved?.(saved);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };

  return (
    <Modal wide title={project?.id ? 'Editar projeto' : 'Novo projeto / pedido'} onClose={onClose}
      footer={<SaveFooter onClose={onClose} busy={busy} formId="project-form" />}>
      <form id="project-form" className="form-grid" onSubmit={submit}>
        <Field label="Nome do projeto *" full><input type="text" required autoFocus placeholder="Ex.: Site da Padaria Central" {...bind('title')} /></Field>
        <Field label="Cliente *">
          <div className="inline-field">
            <select required {...bind('client_id')}>
              <option value="">Escolha...</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` (${c.company})` : ''}</option>)}
            </select>
            <button type="button" className="btn" onClick={() => setNewClient(true)}>+ Novo</button>
          </div>
        </Field>
        <Field label="Serviço solicitado *" hint={!project?.id ? 'As etapas-modelo deste serviço viram o checklist do projeto' : undefined}>
          <select required {...bind('service_id')}>
            <option value="">Escolha...</option>
            {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Área que vai executar">
          <select {...bind('executing_area_id')}>
            <option value="">Mesma do serviço</option>
            {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Quem fechou o serviço">
          <select {...bind('closed_by_id')}>
            <option value="">—</option>
            {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select {...bind('status')}>
            {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Prazo de entrega"><input type="date" {...bind('deadline')} /></Field>
        <Field label="Início"><input type="date" {...bind('start_date')} /></Field>
        <Field label="Valor (R$)"><input type="number" min="0" step="0.01" placeholder="0,00" {...bind('value')} /></Field>
        <Field label="Forma de pagamento">
          <select {...bind('payment_method')}>
            <option value="">A combinar</option>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Status do pagamento" hint="Atualiza sozinho quando houver pagamentos lançados no projeto">
          <select {...bind('payment_status')}>
            {Object.entries(PAYMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Observações" full><textarea {...bind('notes')} /></Field>
      </form>
      {newClient && (
        <ClientForm onClose={() => setNewClient(false)} onSaved={(c) => {
          setClients((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)));
          setForm((f) => ({ ...f, client_id: c.id }));
          setNewClient(false);
        }} />
      )}
    </Modal>
  );
}

// ---------------- Movimentação financeira ----------------
export function TransactionForm({ transaction, defaults = {}, onClose, onSaved }) {
  const { activeServices, services, toast, toastError } = useApp();
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [form, , bind] = useForm({
    kind: 'income', description: '', amount: '', category: '', project_id: '', service_id: '', client_id: '',
    payment_method: '', status: 'paid', due_date: today(), paid_on: today(), ...defaults, ...transaction,
  });
  const id = transaction?.id;
  const loadAttachments = () => id && api.get(`/finance/transactions/${id}/attachments`).then(setAttachments).catch(toastError);
  useEffect(() => {
    api.get('/clients').then(setClients).catch(toastError);
    api.get('/projects').then(setProjects).catch(toastError);
    loadAttachments();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fields = ['kind', 'description', 'amount', 'category', 'project_id', 'service_id', 'client_id',
        'payment_method', 'status', 'due_date', 'paid_on'];
      const body = Object.fromEntries(fields.map((k) => [k, form[k]]));
      if (body.status === 'pending') body.paid_on = '';
      const saved = id ? await api.put(`/finance/transactions/${id}`, body) : await api.post('/finance/transactions', body);
      toast(id ? 'Movimentação atualizada' : 'Movimentação registrada');
      onSaved?.(saved);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const serviceList = id ? services : activeServices;

  return (
    <Modal wide title={id ? 'Editar movimentação' : 'Nova movimentação'} onClose={onClose}
      footer={<SaveFooter onClose={onClose} busy={busy} formId="tx-form" />}>
      <form id="tx-form" className="form-grid" onSubmit={submit}>
        <Field label="Tipo *">
          <select {...bind('kind')}>{Object.entries(TX_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </Field>
        <Field label="Valor (R$) *"><input type="number" min="0.01" step="0.01" required {...bind('amount')} /></Field>
        <Field label="Descrição *" full><input type="text" required autoFocus placeholder="Ex.: Entrada site Padaria, Hospedagem, Notebook" {...bind('description')} /></Field>
        <Field label="Situação">
          <select {...bind('status')}>{Object.entries(TX_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </Field>
        <Field label="Forma de pagamento">
          <select {...bind('payment_method')}>
            <option value="">—</option>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Vencimento / data prevista"><input type="date" {...bind('due_date')} /></Field>
        {form.status === 'paid' && <Field label="Pago em"><input type="date" {...bind('paid_on')} /></Field>}
        <Field label="Projeto" hint="Se escolher, serviço e cliente vêm do projeto">
          <select {...bind('project_id')}>
            <option value="">—</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.client_name}</option>)}
          </select>
        </Field>
        <Field label="Categoria">
          <input type="text" list="categories" placeholder="Ex.: hospedagem, ferramentas, marketing" {...bind('category')} />
          <datalist id="categories">
            {['Hospedagem', 'Domínio', 'Ferramentas', 'Marketing', 'Impostos', 'Equipamentos', 'Freelancer', 'Pró-labore', 'Outros'].map((c) => <option key={c} value={c} />)}
          </datalist>
        </Field>
        {!form.project_id && (
          <>
            <Field label="Serviço">
              <select {...bind('service_id')}>
                <option value="">—</option>
                {serviceList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Cliente">
              <select {...bind('client_id')}>
                <option value="">—</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </>
        )}
      </form>
      {id && (
        <div style={{ marginTop: 18 }}>
          <h3 style={{ marginBottom: 8 }}>Comprovantes</h3>
          <AttachmentsPanel uploadUrl={`/finance/transactions/${id}/attachments`} items={attachments} onChange={loadAttachments} />
        </div>
      )}
    </Modal>
  );
}

// ---------------- Mensalidade (cobrança recorrente) ----------------
export function RecurringForm({ charge, defaults = {}, onClose, onSaved }) {
  const { activeServices, toast, toastError } = useApp();
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [busy, setBusy] = useState(false);
  const maintenance = activeServices.find((s) => s.slug === 'manutencao');
  const [form, , bind] = useForm({
    client_id: '', project_id: '', service_id: maintenance?.id ?? '', description: '', amount: '',
    payment_method: 'pix', day_of_month: 10, start_date: today(), end_date: '', active: true, ...defaults, ...charge,
  });
  useEffect(() => {
    api.get('/clients').then(setClients).catch(toastError);
    api.get('/projects').then(setProjects).catch(toastError);
  }, [toastError]);
  const clientProjects = projects.filter((p) => String(p.client_id) === String(form.client_id));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fields = ['client_id', 'project_id', 'service_id', 'description', 'amount', 'payment_method', 'day_of_month', 'start_date', 'end_date', 'active'];
      const body = Object.fromEntries(fields.map((k) => [k, form[k]]));
      const saved = charge?.id ? await api.put(`/recurring/${charge.id}`, body) : await api.post('/recurring', body);
      toast(charge?.id ? 'Mensalidade atualizada' : 'Mensalidade criada');
      onSaved?.(saved);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  return (
    <Modal title={charge?.id ? 'Editar mensalidade' : 'Nova mensalidade'} onClose={onClose}
      footer={<SaveFooter onClose={onClose} busy={busy} formId="rec-form" />}>
      <form id="rec-form" className="form-grid" onSubmit={submit}>
        <Field label="Cliente *" full>
          <select required {...bind('client_id')}>
            <option value="">Escolha...</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Descrição *" full><input type="text" required placeholder="Ex.: Manutenção mensal do site" {...bind('description')} /></Field>
        <Field label="Valor mensal (R$) *"><input type="number" min="0.01" step="0.01" required {...bind('amount')} /></Field>
        <Field label="Dia do vencimento *" hint="De 1 a 28"><input type="number" min="1" max="28" required {...bind('day_of_month')} /></Field>
        <Field label="Projeto ligado">
          <select {...bind('project_id')}>
            <option value="">—</option>
            {clientProjects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Field>
        <Field label="Serviço">
          <select {...bind('service_id')}>
            <option value="">—</option>
            {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Forma de pagamento">
          <select {...bind('payment_method')}>
            <option value="">—</option>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Começa em" hint="A 1ª cobrança é o primeiro vencimento a partir desta data"><input type="date" {...bind('start_date')} /></Field>
        <Field label="Termina em" hint="Vazio = sem data para acabar"><input type="date" {...bind('end_date')} /></Field>
        <label className="inline-field full"><input type="checkbox" checked={!!form.active} onChange={bind('active').onChange} /> Ativa (gera cobranças todo mês)</label>
      </form>
    </Modal>
  );
}
