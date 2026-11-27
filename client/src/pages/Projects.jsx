// Lista de projetos/pedidos com filtros e busca.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { ProjectForm } from '../components/forms';
import Icon from '../components/Icon';
import { DeadlineBadge, Empty, Loading, PayBadge, Progress, ServiceTag, StatusBadge } from '../components/ui';
import { brl, brDate, PROJECT_STATUS, qs } from '../utils/format';

export default function Projects() {
  const { activeServices, activeMembers } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const { data: clients } = useFetch('/clients');

  // Os filtros ficam na URL: dá para salvar/compartilhar o link já filtrado
  const filters = {
    q: params.get('q') ?? '', status: params.get('status') ?? '', service_id: params.get('service_id') ?? '',
    client_id: params.get('client_id') ?? '', closed_by_id: params.get('closed_by_id') ?? '',
    payment_status: params.get('payment_status') ?? '', overdue: params.get('overdue') ?? '', sort: params.get('sort') ?? 'deadline',
  };
  const setFilter = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  const { data, loading, reload } = useFetch(`/projects${qs(filters)}`);
  const statusIsCustom = filters.status && !PROJECT_STATUS[filters.status];

  return (
    <div>
      <div className="page-head">
        <h1>Projetos</h1>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" /> Novo projeto</button>
        </div>
      </div>

      <div className="filters">
        <input type="search" placeholder="Buscar por nome, cliente..." value={filters.q} onChange={(e) => setFilter('q', e.target.value)} />
        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Status">
          <option value="">Todos os status</option>
          {statusIsCustom && <option value={filters.status}>Ativos</option>}
          {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={filters.service_id} onChange={(e) => setFilter('service_id', e.target.value)} aria-label="Serviço">
          <option value="">Todos os serviços</option>
          {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filters.client_id} onChange={(e) => setFilter('client_id', e.target.value)} aria-label="Cliente">
          <option value="">Todos os clientes</option>
          {(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={filters.closed_by_id} onChange={(e) => setFilter('closed_by_id', e.target.value)} aria-label="Quem fechou">
          <option value="">Fechado por qualquer um</option>
          {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select value={filters.payment_status} onChange={(e) => setFilter('payment_status', e.target.value)} aria-label="Pagamento">
          <option value="">Qualquer pagamento</option>
          <option value="pending">Pagamento pendente</option>
          <option value="partial">Pagamento parcial</option>
          <option value="paid">Pago</option>
        </select>
        <select value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label="Ordenar">
          <option value="deadline">Ordenar por prazo</option>
          <option value="recent">Mais recentes</option>
        </select>
        <label className="check"><input type="checkbox" checked={filters.overdue === '1'} onChange={(e) => setFilter('overdue', e.target.checked ? '1' : '')} /> Só atrasados</label>
      </div>

      <div className="card">
        {loading && !data ? <Loading /> : !data?.length ? <Empty>Nenhum projeto encontrado.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Projeto</th><th>Serviço</th><th>Status</th><th>Prazo</th><th>Etapas</th><th className="right">Valor</th><th>Pagamento</th><th className="hide-mobile">Fechado por</th></tr>
              </thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/projetos/${p.id}`)}>
                    <td><b>{p.title}</b><div className="small muted">{p.client_name}</div></td>
                    <td><ServiceTag id={p.service_id} name={p.service_name} />{p.area_name && p.area_name !== p.service_name && <div className="small muted">exec.: {p.area_name}</div>}</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td className="nowrap">{p.deadline ? <>{brDate(p.deadline)}<div><DeadlineBadge date={p.deadline} status={p.status} /></div></> : <span className="muted">—</span>}</td>
                    <td><Progress done={p.checklist_done} total={p.checklist_total} /></td>
                    <td className="right num nowrap">{brl(p.value)}</td>
                    <td><PayBadge status={p.payment_status} /></td>
                    <td className="hide-mobile">{p.closed_by_name ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {creating && (
        <ProjectForm defaults={{ service_id: filters.service_id, client_id: filters.client_id }} onClose={() => setCreating(false)}
          onSaved={(p) => { setCreating(false); reload(); navigate(`/projetos/${p.id}`); }} />
      )}
    </div>
  );
}
