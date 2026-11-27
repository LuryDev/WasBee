// Página de cada serviço: responsável, projetos em andamento, status, prazos e checklist de etapas.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { ProjectForm } from '../components/forms';
import Icon from '../components/Icon';
import { DeadlineBadge, Empty, Loading, PayBadge, Progress, StatusBadge, Tabs } from '../components/ui';
import { brl, brDate, daysUntil } from '../utils/format';

function TemplateEditor({ service, onSaved }) {
  const { toast, toastError } = useApp();
  const [text, setText] = useState('');
  useEffect(() => { setText(service.checklist.map((c) => c.title).join('\n')); }, [service]);
  const save = async () => {
    try {
      await api.put(`/services/${service.id}/checklist-templates`, { items: text.split('\n').map((title) => ({ title })) });
      toast('Etapas-modelo salvas'); onSaved();
    } catch (e) { toastError(e); }
  };
  return (
    <div className="card">
      <div className="card-head"><h2>Checklist de etapas (modelo)</h2>
        <div className="actions"><button type="button" className="btn sm primary" onClick={save}>Salvar etapas</button></div></div>
      <div className="card-body stack">
        <p className="small muted" style={{ margin: 0 }}>Uma etapa por linha. Todo projeto novo deste serviço começa com estas etapas (e cada projeto pode ajustar as suas).</p>
        <textarea rows={Math.max(6, service.checklist.length + 2)} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    </div>
  );
}

export default function ServicePage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { activeMembers, serviceColor, loadServices, toast, toastError } = useApp();
  const { data: s, loading, error, reload } = useFetch(`/services/slug/${slug}`);
  const [tab, setTab] = useState('active');
  const [creating, setCreating] = useState(false);

  if (loading && !s) return <Loading />;
  if (error) return <Empty>{error}</Empty>;

  const setOwner = async (ownerId) => {
    try { await api.put(`/services/${s.id}`, { owner_id: ownerId }); toast('Responsável atualizado'); reload(); loadServices(); } catch (e) { toastError(e); }
  };
  const isActive = (p) => ['approved', 'in_progress', 'in_review'].includes(p.status);
  const groups = {
    active: s.projects.filter(isActive),
    quote: s.projects.filter((p) => p.status === 'quote'),
    paused: s.projects.filter((p) => p.status === 'paused'),
    delivered: s.projects.filter((p) => p.status === 'delivered'),
  };
  const late = groups.active.filter((p) => p.deadline && daysUntil(p.deadline) < 0).length;
  const inProgressValue = groups.active.reduce((sum, p) => sum + Number(p.value), 0);
  const list = groups[tab];

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <div className="small muted"><Link to="/servicos">Serviços</Link></div>
          <h1 className="inline-field"><i className="dot" style={{ background: serviceColor(s.id), width: 14, height: 14 }} />{s.name}</h1>
          {s.description && <div className="muted">{s.description}</div>}
        </div>
        <div className="actions">
          {s.channel_id && <Link className="btn" to={`/chat/${s.channel_id}`}><Icon name="chat" size={16} /> Chat</Link>}
          <button type="button" className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" /> Novo projeto</button>
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card stat">
          <div className="label">Responsável</div>
          <select value={s.owner_id ?? ''} onChange={(e) => setOwner(e.target.value || null)} style={{ marginTop: 6 }} aria-label="Responsável">
            <option value="">Definir responsável...</option>
            {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.job_title}</option>)}
          </select>
        </div>
        <div className="card stat"><div className="label">Em andamento</div><div className="value">{groups.active.length}</div><div className="sub">{groups.quote.length} orçamento(s) aberto(s)</div></div>
        <div className="card stat"><div className="label">Atrasados</div><div className={`value ${late ? 'danger-text' : ''}`}>{late}</div></div>
        <div className="card stat"><div className="label">Valor em andamento</div><div className="value">{brl(inProgressValue)}</div></div>
      </div>

      <div className="card">
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <Tabs value={tab} onChange={setTab} tabs={[
            ['active', `Em andamento (${groups.active.length})`], ['quote', `Orçamentos (${groups.quote.length})`],
            ['paused', `Pausados (${groups.paused.length})`], ['delivered', `Entregues (${groups.delivered.length})`],
          ]} />
        </div>
        {!list.length ? <Empty>Nenhum projeto aqui.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Projeto</th><th>Status</th><th>Prazo</th><th>Etapas</th><th className="right">Valor</th><th>Pagamento</th></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/projetos/${p.id}`)}>
                    <td><b>{p.title}</b><div className="small muted">{p.client_name}{!p.requested_here ? ' · executado por esta área' : ''}</div></td>
                    <td><StatusBadge status={p.status} /></td>
                    <td className="nowrap">{brDate(p.deadline)} <DeadlineBadge date={p.deadline} status={p.status} /></td>
                    <td><Progress done={p.checklist_done} total={p.checklist_total} /></td>
                    <td className="right num nowrap">{brl(p.value)}</td>
                    <td><PayBadge status={p.payment_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <TemplateEditor service={s} onSaved={reload} />
      {creating && <ProjectForm defaults={{ service_id: s.id }} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/projetos/${p.id}`)} />}
    </div>
  );
}
