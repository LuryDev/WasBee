// Quadro kanban: arraste os cartões entre colunas (no celular, use o seletor de status do cartão).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { ProjectForm } from '../components/forms';
import Icon from '../components/Icon';
import { DeadlineBadge, Loading, Progress } from '../components/ui';
import { brl, PROJECT_STATUS, qs, STATUS_ORDER } from '../utils/format';

export default function Kanban() {
  const { activeServices, serviceColor, toastError } = useApp();
  const [serviceId, setServiceId] = useState('');
  const [hideDelivered, setHideDelivered] = useState(true);
  const [dragId, setDragId] = useState(null);
  const [overCol, setOverCol] = useState(null);
  const [creating, setCreating] = useState(false);
  const { data, setData, loading, reload } = useFetch(`/projects/board${qs({ service_id: serviceId })}`);

  const columns = useMemo(() => {
    const cols = Object.fromEntries(STATUS_ORDER.map((s) => [s, []]));
    (data ?? []).forEach((p) => cols[p.status]?.push(p));
    return cols;
  }, [data]);
  const visible = STATUS_ORDER.filter((s) => !(hideDelivered && s === 'delivered'));

  // Posição nova = meio do caminho entre os vizinhos (não precisa renumerar a coluna)
  const move = async (id, status, beforeId = null) => {
    const card = data.find((p) => p.id === id);
    const col = columns[status].filter((p) => p.id !== id);
    let pos;
    if (beforeId) {
      const idx = col.findIndex((p) => p.id === beforeId);
      const next = Number(col[idx].board_position);
      const prev = idx > 0 ? Number(col[idx - 1].board_position) : next - 1;
      pos = (prev + next) / 2;
    } else {
      pos = col.length ? Number(col[col.length - 1].board_position) + 1 : 1;
    }
    if (card.status === status && Number(card.board_position) === pos) return;
    // atualização otimista: move na tela na hora e confirma com o servidor
    setData((list) => list.map((p) => (p.id === id ? { ...p, status, board_position: pos } : p))
      .sort((a, b) => Number(a.board_position) - Number(b.board_position)));
    try {
      await api.patch(`/projects/${id}/move`, { status, board_position: pos });
    } catch (e) { toastError(e); reload(); }
  };

  if (loading && !data) return <Loading />;
  return (
    <div>
      <div className="page-head">
        <h1>Kanban</h1>
        <div className="actions">
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} aria-label="Serviço">
            <option value="">Todos os serviços</option>
            {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="inline-field"><input type="checkbox" checked={hideDelivered} onChange={(e) => setHideDelivered(e.target.checked)} /> Esconder entregues</label>
          <button type="button" className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" /> Novo</button>
        </div>
      </div>
      <div className="kanban">
        {visible.map((status) => (
          <div key={status} className={`kanban-col ${overCol === status ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOverCol(status); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverCol(null); }}
            onDrop={(e) => { e.preventDefault(); setOverCol(null); if (dragId) move(dragId, status); }}>
            <div className="kanban-col-head">{PROJECT_STATUS[status]} <span className="badge">{columns[status].length}</span></div>
            {columns[status].map((p) => (
              <div key={p.id} className={`kanban-card ${dragId === p.id ? 'dragging' : ''}`} draggable
                onDragStart={(e) => { setDragId(p.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragEnd={() => setDragId(null)}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOverCol(null); if (dragId && dragId !== p.id) move(dragId, status, p.id); }}>
                <Link to={`/projetos/${p.id}`} className="title" style={{ display: 'block', color: 'inherit' }}>{p.title}</Link>
                <div className="meta" style={{ marginBottom: 6 }}>
                  <i className="dot" style={{ background: serviceColor(p.service_id) }} /> {p.service_name} · {p.client_name}
                </div>
                <div className="meta">
                  <DeadlineBadge date={p.deadline} status={p.status} />
                  {Number(p.value) > 0 && <span className="num">{brl(p.value)}</span>}
                  {p.checklist_total > 0 && <Progress done={p.checklist_done} total={p.checklist_total} />}
                </div>
                <select aria-label="Mudar status" value={p.status} onChange={(e) => move(p.id, e.target.value)}>
                  {STATUS_ORDER.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s]}</option>)}
                </select>
              </div>
            ))}
          </div>
        ))}
      </div>
      {creating && <ProjectForm defaults={{ service_id: serviceId }} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
    </div>
  );
}
