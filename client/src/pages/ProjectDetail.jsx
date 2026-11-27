// Página do projeto: dados, etapas (checklist), financeiro, anexos, documentos e histórico.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { AttachmentsPanel } from '../components/Attachments';
import { ProjectForm, TransactionForm } from '../components/forms';
import Icon from '../components/Icon';
import {
  DeadlineBadge, Empty, Field, Loading, Modal, PayBadge, Progress, ServiceTag, Tabs, TxKindBadge,
} from '../components/ui';
import {
  brl, brDate, brDateTime, DOC_KIND, DOC_STATUS, PAYMENT_METHOD, PROJECT_STATUS, STATUS_ORDER, today,
} from '../utils/format';

// ---------- Etapas ----------
function Checklist({ project, reload }) {
  const { toastError } = useApp();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  // Marcação "otimista": a caixinha muda na hora e o servidor confirma em seguida
  const [optimistic, setOptimistic] = useState({});
  const items = project.checklist.map((i) => (i.id in optimistic ? { ...i, done: optimistic[i.id] } : i));
  const done = items.filter((i) => i.done).length;

  const add = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try { await api.post(`/projects/${project.id}/checklist`, { title, due_date: due }); setTitle(''); setDue(''); reload(); } catch (err) { toastError(err); }
  };
  const update = async (item, body) => {
    if ('done' in body) setOptimistic((o) => ({ ...o, [item.id]: body.done }));
    try { await api.put(`/projects/checklist/${item.id}`, body); await reload(); } catch (err) { toastError(err); }
    if ('done' in body) setOptimistic((o) => { const n = { ...o }; delete n[item.id]; return n; });
  };
  const remove = async (item) => {
    if (!window.confirm(`Remover a etapa "${item.title}"?`)) return;
    try { await api.del(`/projects/checklist/${item.id}`); reload(); } catch (err) { toastError(err); }
  };
  const moveItem = async (index, dir) => {
    const ids = items.map((i) => i.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    try { await api.put(`/projects/${project.id}/checklist/order`, { ids }); reload(); } catch (err) { toastError(err); }
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>Etapas</h2>
        <div className="actions"><Progress done={done} total={items.length} /></div>
      </div>
      {!items.length && <Empty>Nenhuma etapa. Adicione abaixo.</Empty>}
      {items.map((item, i) => (
        <div key={item.id} className={`check-item ${item.done ? 'done' : ''}`}>
          <input type="checkbox" checked={item.done} onChange={(e) => update(item, { done: e.target.checked })} aria-label={`Concluir ${item.title}`} />
          <div className="title">
            <span className="t">{item.title}</span>
            {item.done && item.done_by_name && <div className="small muted">Concluída por {item.done_by_name} em {brDateTime(item.done_at)}</div>}
          </div>
          <input type="date" value={item.due_date ?? ''} onChange={(e) => update(item, { due_date: e.target.value })} style={{ width: 150 }} aria-label="Prazo da etapa" />
          <button type="button" className="btn sm ghost icon hide-mobile" onClick={() => moveItem(i, -1)} title="Subir" disabled={i === 0}>↑</button>
          <button type="button" className="btn sm ghost icon hide-mobile" onClick={() => moveItem(i, 1)} title="Descer" disabled={i === items.length - 1}>↓</button>
          <button type="button" className="btn sm ghost icon danger" onClick={() => remove(item)} title="Remover"><Icon name="trash" size={15} /></button>
        </div>
      ))}
      <form className="check-item" onSubmit={add}>
        <input type="text" placeholder="Nova etapa..." value={title} onChange={(e) => setTitle(e.target.value)} />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} style={{ width: 150 }} aria-label="Prazo" />
        <button type="submit" className="btn primary sm">Adicionar</button>
      </form>
    </div>
  );
}

// ---------- Financeiro do projeto ----------
function ProjectFinance({ project, reload }) {
  const { toast, toastError } = useApp();
  const [txForm, setTxForm] = useState(null);
  const [installments, setInstallments] = useState(false);
  const [inst, setInst] = useState({ count: 2, first_due_date: today(), total: project.value, payment_method: project.payment_method ?? 'pix' });
  const income = project.transactions.filter((t) => t.kind === 'income' && !t.recurring_charge_id);
  const pendingTotal = income.filter((t) => t.status === 'pending').reduce((s, t) => s + Number(t.amount), 0);

  const pay = async (t) => {
    try { await api.post(`/finance/transactions/${t.id}/pay`); toast('Marcado como pago'); reload(); } catch (e) { toastError(e); }
  };
  const createInstallments = async (e) => {
    e.preventDefault();
    try { await api.post(`/projects/${project.id}/installments`, inst); setInstallments(false); toast('Parcelas criadas'); reload(); } catch (err) { toastError(err); }
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>Pagamentos</h2>
        <div className="actions">
          <button type="button" className="btn sm" onClick={() => setInstallments(true)}>Gerar parcelas</button>
          <button type="button" className="btn sm primary" onClick={() => setTxForm({ defaults: { kind: 'income', project_id: project.id, description: project.title, amount: Math.max(0, project.value - project.paid_total) || '', payment_method: project.payment_method ?? '' } })}>
            <Icon name="plus" size={15} /> Registrar pagamento
          </button>
        </div>
      </div>
      <div className="card-body">
        <dl className="info-grid" style={{ margin: 0 }}>
          <div><dt>Valor do projeto</dt><dd className="num">{brl(project.value)}</dd></div>
          <div><dt>Recebido</dt><dd className="num success-text">{brl(project.paid_total)}</dd></div>
          <div><dt>Pendente lançado</dt><dd className="num">{brl(pendingTotal)}</dd></div>
          <div><dt>Situação</dt><dd><PayBadge status={project.payment_status} /></dd></div>
        </dl>
      </div>
      {!project.transactions.length ? <Empty>Nenhum pagamento lançado. Use “Registrar pagamento” ou “Gerar parcelas”.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Descrição</th><th>Tipo</th><th>Vencimento</th><th>Situação</th><th className="right">Valor</th><th /></tr></thead>
            <tbody>
              {project.transactions.map((t) => (
                <tr key={t.id}>
                  <td>{t.description}{t.recurring_charge_id && <div className="small muted">mensalidade</div>}</td>
                  <td><TxKindBadge kind={t.kind} /></td>
                  <td className="nowrap">{brDate(t.due_date)}</td>
                  <td>{t.status === 'paid' ? <span className="badge green">Pago {brDate(t.paid_on)}</span> : <span className={`badge ${t.due_date < today() ? 'red' : 'yellow'}`}>{t.due_date < today() ? 'Atrasado' : 'Pendente'}</span>}</td>
                  <td className="right num nowrap">{brl(t.amount)}</td>
                  <td className="actions">
                    {t.status === 'pending' && <button type="button" className="btn sm" onClick={() => pay(t)}><Icon name="check" size={14} /> Pago</button>}
                    <button type="button" className="btn sm ghost icon" onClick={() => setTxForm({ transaction: t })} title="Editar"><Icon name="edit" size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {project.recurring.length > 0 && (
        <div className="card-body small muted">
          Mensalidades ligadas: {project.recurring.map((r) => `${r.description} (${brl(r.amount)} todo dia ${r.day_of_month}${r.active ? '' : ', pausada'})`).join('; ')}. Gerencie em <Link to="/financeiro?tab=recurring">Financeiro › Mensalidades</Link>.
        </div>
      )}
      {txForm && <TransactionForm {...txForm} onClose={() => setTxForm(null)} onSaved={() => { setTxForm(null); reload(); }} />}
      {installments && (
        <Modal title="Gerar parcelas" onClose={() => setInstallments(false)}
          footer={<><button type="button" className="btn" onClick={() => setInstallments(false)}>Cancelar</button><button className="btn primary" type="submit" form="inst-form">Gerar</button></>}>
          <form id="inst-form" className="form-grid" onSubmit={createInstallments}>
            <Field label="Valor total (R$)"><input type="number" min="0.01" step="0.01" required value={inst.total} onChange={(e) => setInst({ ...inst, total: e.target.value })} /></Field>
            <Field label="Número de parcelas"><input type="number" min="1" max="48" required value={inst.count} onChange={(e) => setInst({ ...inst, count: e.target.value })} /></Field>
            <Field label="1º vencimento"><input type="date" required value={inst.first_due_date} onChange={(e) => setInst({ ...inst, first_due_date: e.target.value })} /></Field>
            <Field label="Forma de pagamento">
              <select value={inst.payment_method} onChange={(e) => setInst({ ...inst, payment_method: e.target.value })}>
                {Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <p className="full small muted" style={{ margin: 0 }}>Cria {inst.count} entrada(s) pendente(s) de cerca de {brl((Number(inst.total) || 0) / (Number(inst.count) || 1))}, uma por mês. Marque cada uma como paga quando o dinheiro entrar.</p>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ---------- Documentos (orçamento/contrato) ----------
function Documents({ project, reload }) {
  const { toast, toastError } = useApp();
  const { data: templates } = useFetch('/documents/templates');
  const [templateId, setTemplateId] = useState('');
  const [editing, setEditing] = useState(null);
  const usable = (templates ?? []).filter((t) => !t.service_id || t.service_id === project.service_id);

  const generate = async () => {
    if (!templateId) return;
    try {
      const d = await api.post(`/documents/project/${project.id}`, { template_id: templateId });
      reload(); setEditing(d); toast('Documento gerado. Revise o texto antes de enviar.');
    } catch (e) { toastError(e); }
  };
  const open = async (d) => { try { setEditing(await api.get(`/documents/${d.id}`)); } catch (e) { toastError(e); } };
  const save = async (e) => {
    e.preventDefault();
    try { await api.put(`/documents/${editing.id}`, { title: editing.title, content: editing.content, status: editing.status }); toast('Documento salvo'); setEditing(null); reload(); } catch (err) { toastError(err); }
  };
  const remove = async (d) => {
    if (!window.confirm(`Excluir "${d.title}"?`)) return;
    try { await api.del(`/documents/${d.id}`); reload(); } catch (e) { toastError(e); }
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>Orçamentos e contratos</h2>
        <div className="actions inline">
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label="Modelo" style={{ width: 220 }}>
            <option value="">Escolha um modelo...</option>
            {usable.map((t) => <option key={t.id} value={t.id}>{DOC_KIND[t.kind]}: {t.name}</option>)}
          </select>
          <button type="button" className="btn sm primary" onClick={generate} disabled={!templateId}>Gerar</button>
        </div>
      </div>
      {!project.documents.length ? <Empty>Nenhum documento. Os modelos ficam em <Link to="/modelos">Modelos de documentos</Link>.</Empty> : (
        <ul className="list">
          {project.documents.map((d) => (
            <li key={d.id} className="list-item">
              <Icon name="file" />
              <div className="grow">
                <button type="button" className="btn ghost sm" style={{ padding: 0 }} onClick={() => open(d)}>{d.title}</button>
                <div className="small muted">{d.created_by_name ?? ''} · {brDateTime(d.created_at)}</div>
              </div>
              <span className={`badge ${d.status === 'signed' ? 'green' : d.status === 'sent' ? 'blue' : ''}`}>{DOC_STATUS[d.status]}</span>
              <a className="btn sm ghost icon" href={`/api/documents/${d.id}/pdf`} title="Baixar PDF"><Icon name="download" size={15} /></a>
              <button type="button" className="btn sm ghost icon danger" onClick={() => remove(d)} title="Excluir"><Icon name="trash" size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <Modal wide title="Documento" onClose={() => setEditing(null)}
          footer={<>
            <a className="btn" href={`/api/documents/${editing.id}/pdf`}><Icon name="download" size={15} /> PDF</a>
            <button type="button" className="btn" onClick={() => setEditing(null)}>Fechar</button>
            <button type="submit" form="doc-form" className="btn primary">Salvar</button>
          </>}>
          <form id="doc-form" className="form-grid" onSubmit={save}>
            <Field label="Título"><input type="text" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <Field label="Situação">
              <select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                {Object.entries(DOC_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Texto" full><textarea className="doc-editor" value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ---------- Histórico ----------
function History({ items }) {
  if (!items.length) return <div className="card"><Empty>Sem alterações registradas.</Empty></div>;
  return (
    <div className="card">
      {items.map((h) => (
        <div key={h.id} className="history-item">
          <div style={{ flex: 1 }}>
            <div><b>{h.member_name ?? 'Sistema'}</b> · {h.summary}</div>
            {h.changes && (
              <div className="history-changes">
                {Object.entries(h.changes).map(([k, v]) => (
                  <div key={k}>{k}: <s>{String(k === 'status' ? PROJECT_STATUS[v.from] ?? v.from ?? '—' : v.from ?? '—')}</s> → {String(k === 'status' ? PROJECT_STATUS[v.to] ?? v.to ?? '—' : v.to ?? '—')}</div>
                ))}
              </div>
            )}
          </div>
          <span className="small muted nowrap">{brDateTime(h.created_at)}</span>
        </div>
      ))}
    </div>
  );
}

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast, toastError } = useApp();
  const { data: p, loading, error, reload } = useFetch(`/projects/${id}`);
  const [tab, setTab] = useState('overview');
  const [editing, setEditing] = useState(false);

  if (loading && !p) return <Loading />;
  if (error) return <Empty>{error} <Link to="/projetos">Voltar</Link></Empty>;

  const changeStatus = async (status) => {
    try { await api.put(`/projects/${p.id}`, { status }); toast(`Status: ${PROJECT_STATUS[status]}`); reload(); } catch (e) { toastError(e); }
  };
  const remove = async () => {
    if (!window.confirm(`Excluir o projeto "${p.title}"? Etapas, anexos, documentos e o chat do projeto serão apagados. Os pagamentos continuam no financeiro.`)) return;
    try { await api.del(`/projects/${p.id}`); toast('Projeto excluído'); navigate('/projetos'); } catch (e) { toastError(e); }
  };

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <div className="small muted"><Link to="/projetos">Projetos</Link> › {p.client_name}</div>
          <h1>{p.title}</h1>
        </div>
        <div className="actions">
          <select value={p.status} onChange={(e) => changeStatus(e.target.value)} aria-label="Status" style={{ width: 160 }}>
            {STATUS_ORDER.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s]}</option>)}
          </select>
          {p.channel_id && <Link className="btn" to={`/chat/${p.channel_id}`}><Icon name="chat" size={16} /> Chat</Link>}
          <button type="button" className="btn" onClick={() => setEditing(true)}><Icon name="edit" size={16} /> Editar</button>
          <button type="button" className="btn danger icon" onClick={remove} title="Excluir projeto"><Icon name="trash" size={16} /></button>
        </div>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        ['overview', 'Visão geral'], ['finance', 'Financeiro'], ['files', `Anexos (${p.attachments.length})`],
        ['docs', `Documentos (${p.documents.length})`], ['history', 'Histórico'],
      ]} />

      {tab === 'overview' && (
        <>
          <div className="card card-pad">
            <dl className="info-grid" style={{ margin: 0 }}>
              <div><dt>Cliente</dt><dd><Link to={`/clientes/${p.client_id}`}>{p.client_name}</Link>{p.client_company ? ` · ${p.client_company}` : ''}</dd></div>
              <div><dt>Serviço solicitado</dt><dd><Link to={`/servicos/${p.service_slug}`}><ServiceTag id={p.service_id} name={p.service_name} /></Link></dd></div>
              <div><dt>Área que executa</dt><dd>{p.area_name ? <Link to={`/servicos/${p.area_slug}`}>{p.area_name}</Link> : 'Mesma do serviço'}</dd></div>
              <div><dt>Quem fechou</dt><dd>{p.closed_by_name ?? '—'}</dd></div>
              <div><dt>Prazo</dt><dd>{brDate(p.deadline)} <DeadlineBadge date={p.deadline} status={p.status} /></dd></div>
              <div><dt>Início</dt><dd>{brDate(p.start_date)}</dd></div>
              {p.delivered_on && <div><dt>Entregue em</dt><dd>{brDate(p.delivered_on)}</dd></div>}
              <div><dt>Valor</dt><dd className="num">{brl(p.value)}</dd></div>
              <div><dt>Forma de pagamento</dt><dd>{PAYMENT_METHOD[p.payment_method] ?? 'A combinar'}</dd></div>
              <div><dt>Pagamento</dt><dd><PayBadge status={p.payment_status} /> <span className="small muted">{brl(p.paid_total)} recebido</span></dd></div>
            </dl>
            {p.notes && <><h3 style={{ margin: '18px 0 6px' }}>Observações</h3><div style={{ whiteSpace: 'pre-wrap' }}>{p.notes}</div></>}
          </div>
          <Checklist project={p} reload={reload} />
        </>
      )}
      {tab === 'finance' && <ProjectFinance project={p} reload={reload} />}
      {tab === 'files' && <div className="card card-pad"><AttachmentsPanel uploadUrl={`/projects/${p.id}/attachments`} items={p.attachments} onChange={reload} /></div>}
      {tab === 'docs' && <Documents project={p} reload={reload} />}
      {tab === 'history' && <History items={p.history} />}

      {editing && <ProjectForm project={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
    </div>
  );
}
