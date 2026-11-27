// Histórico de alterações: quem mudou o quê e quando, com filtros.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Empty, Loading } from '../components/ui';
import { brDate, brTime, ENTITY_LABEL, isoDate, qs } from '../utils/format';

const linkTo = (h) => {
  if (h.action === 'delete') return null;
  if (h.entity_type === 'project') return `/projetos/${h.entity_id}`;
  if (h.entity_type === 'client') return `/clientes/${h.entity_id}`;
  if (h.entity_type === 'transaction') return '/financeiro';
  if (h.entity_type === 'recurring') return '/financeiro?tab=recurring';
  return null;
};

export default function History() {
  const { members, toastError } = useApp();
  const [filters, setFilters] = useState({ member_id: '', entity_type: '', q: '' });
  const [items, setItems] = useState(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    setItems(null);
    api.get(`/audit${qs({ ...filters, limit: 100 })}`).then((d) => { setItems(d); setMore(d.length === 100); }).catch(toastError);
  }, [filters, toastError]);
  const loadMore = async () => {
    const d = await api.get(`/audit${qs({ ...filters, limit: 100, before_id: items[items.length - 1].id })}`);
    setItems([...items, ...d]); setMore(d.length === 100);
  };

  let lastDay = null;
  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}><h1>Histórico de alterações</h1></div>
      <div className="filters" style={{ marginBottom: 0 }}>
        <select value={filters.member_id} onChange={(e) => setFilters({ ...filters, member_id: e.target.value })} aria-label="Pessoa">
          <option value="">Todas as pessoas</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select value={filters.entity_type} onChange={(e) => setFilters({ ...filters, entity_type: e.target.value })} aria-label="Área">
          <option value="">Tudo</option>
          {Object.entries(ENTITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="search" placeholder="Buscar no histórico..." value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
      </div>
      <div className="card">
        {!items ? <Loading /> : !items.length ? <Empty>Nada encontrado.</Empty> : items.map((h) => {
          const day = isoDate(new Date(h.created_at));
          const divider = day !== lastDay;
          lastDay = day;
          const to = linkTo(h);
          return (
            <div key={h.id}>
              {divider && <div className="chat-group" style={{ background: 'var(--color-surface-2)' }}>{brDate(day)}</div>}
              <div className="history-item">
                <span className="small muted nowrap" style={{ width: 44 }}>{brTime(h.created_at)}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{h.member_name ?? 'Sistema'}</b> · {to ? <Link to={to}>{h.summary}</Link> : h.summary}
                  {h.changes && <div className="history-changes">{Object.entries(h.changes).map(([k, v]) => `${k}: ${v.from ?? '—'} → ${v.to ?? '—'}`).join(' · ')}</div>}
                </div>
                <span className="badge">{ENTITY_LABEL[h.entity_type] ?? h.entity_type}</span>
              </div>
            </div>
          );
        })}
        {more && <div className="card-body" style={{ textAlign: 'center' }}><button type="button" className="btn" onClick={loadMore}>Carregar mais</button></div>}
      </div>
    </div>
  );
}
