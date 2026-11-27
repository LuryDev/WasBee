// Ficha do cliente: contato, origem, histórico de projetos e de pagamentos, anexos.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { AttachmentsPanel } from '../components/Attachments';
import { ClientForm, ProjectForm } from '../components/forms';
import Icon from '../components/Icon';
import { Empty, Loading, PayBadge, StatusBadge, TxKindBadge } from '../components/ui';
import { brl, brDate } from '../utils/format';

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast, toastError } = useApp();
  const { data: c, loading, error, reload } = useFetch(`/clients/${id}`);
  const [editing, setEditing] = useState(false);
  const [newProject, setNewProject] = useState(false);

  if (loading && !c) return <Loading />;
  if (error) return <Empty>{error}</Empty>;
  const paid = c.transactions.filter((t) => t.kind === 'income' && t.status === 'paid').reduce((s, t) => s + Number(t.amount), 0);
  const pending = c.transactions.filter((t) => t.kind === 'income' && t.status === 'pending').reduce((s, t) => s + Number(t.amount), 0);

  const remove = async () => {
    if (!window.confirm(`Excluir o cliente "${c.name}"?`)) return;
    try { await api.del(`/clients/${c.id}`); toast('Cliente excluído'); navigate('/clientes'); } catch (e) { toastError(e); }
  };
  const whatsapp = c.phone ? `https://wa.me/${c.phone.replace(/\D/g, '').replace(/^(?!55)/, '55')}` : null;

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <div className="small muted"><Link to="/clientes">Clientes</Link></div>
          <h1>{c.name}</h1>
          {c.company && <div className="muted">{c.company}</div>}
        </div>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => setNewProject(true)}><Icon name="plus" /> Novo projeto</button>
          <button type="button" className="btn" onClick={() => setEditing(true)}><Icon name="edit" size={16} /> Editar</button>
          <button type="button" className="btn danger icon" onClick={remove} title="Excluir cliente"><Icon name="trash" size={16} /></button>
        </div>
      </div>

      <div className="grid grid-3">
        <div className="card stat"><div className="label">Total pago</div><div className="value success-text">{brl(paid)}</div></div>
        <div className="card stat"><div className="label">A receber</div><div className="value">{brl(pending)}</div></div>
        <div className="card stat"><div className="label">Projetos</div><div className="value">{c.projects.length}</div></div>
      </div>

      <div className="card card-pad">
        <dl className="info-grid" style={{ margin: 0 }}>
          <div><dt>Telefone</dt><dd>{c.phone ?? '—'} {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="small">WhatsApp</a>}</dd></div>
          <div><dt>E-mail</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '—'}</dd></div>
          <div><dt>CPF/CNPJ</dt><dd>{c.tax_id ?? '—'}</dd></div>
          <div><dt>Origem</dt><dd>{c.origin ?? '—'}</dd></div>
          <div><dt>Cliente desde</dt><dd>{brDate(c.created_at)}</dd></div>
        </dl>
        {c.notes && <><h3 style={{ margin: '18px 0 6px' }}>Observações</h3><div style={{ whiteSpace: 'pre-wrap' }}>{c.notes}</div></>}
      </div>

      <div className="card">
        <div className="card-head"><h2>Projetos</h2></div>
        {!c.projects.length ? <Empty>Nenhum projeto ainda.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Projeto</th><th>Serviço</th><th>Status</th><th>Prazo</th><th className="right">Valor</th><th>Pagamento</th></tr></thead>
            <tbody>{c.projects.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => navigate(`/projetos/${p.id}`)}>
                <td><b>{p.title}</b></td><td>{p.service_name}</td><td><StatusBadge status={p.status} /></td>
                <td>{brDate(p.deadline)}</td><td className="right num">{brl(p.value)}</td><td><PayBadge status={p.payment_status} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h2>Pagamentos</h2></div>
        {!c.transactions.length ? <Empty>Nenhum pagamento registrado.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Situação</th><th className="right">Valor</th></tr></thead>
            <tbody>{c.transactions.map((t) => (
              <tr key={t.id}>
                <td className="nowrap">{brDate(t.paid_on ?? t.due_date)}</td>
                <td>{t.description}{t.project_title && <div className="small muted">{t.project_title}</div>}</td>
                <td><TxKindBadge kind={t.kind} /></td>
                <td>{t.status === 'paid' ? <span className="badge green">Pago</span> : <span className="badge yellow">Pendente</span>}</td>
                <td className="right num nowrap">{brl(t.amount)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h2>Anexos</h2></div>
        <div className="card-body"><AttachmentsPanel uploadUrl={`/clients/${c.id}/attachments`} items={c.attachments} onChange={reload} /></div>
      </div>

      {editing && <ClientForm client={c} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      {newProject && <ProjectForm defaults={{ client_id: c.id }} onClose={() => setNewProject(false)} onSaved={(p) => navigate(`/projetos/${p.id}`)} />}
    </div>
  );
}
