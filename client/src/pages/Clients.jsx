// Lista de clientes com busca, totais pagos e pendentes.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFetch } from '../hooks/useFetch';
import { ClientForm } from '../components/forms';
import Icon from '../components/Icon';
import { Empty, Loading } from '../components/ui';
import { brl, qs } from '../utils/format';

export default function Clients() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const { data, loading, reload } = useFetch(`/clients${qs({ q })}`);
  return (
    <div>
      <div className="page-head">
        <h1>Clientes</h1>
        <div className="actions"><button type="button" className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" /> Novo cliente</button></div>
      </div>
      <div className="filters"><input type="search" placeholder="Buscar por nome, empresa, e-mail ou telefone" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 420 }} /></div>
      <div className="card">
        {loading && !data ? <Loading /> : !data?.length ? <Empty>Nenhum cliente encontrado.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Cliente</th><th>Contato</th><th>Origem</th><th className="right">Projetos</th><th className="right">Pago</th><th className="right">A receber</th></tr></thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => navigate(`/clientes/${c.id}`)}>
                    <td><b>{c.name}</b>{c.company && <div className="small muted">{c.company}</div>}</td>
                    <td>{c.phone ?? ''}{c.email && <div className="small muted">{c.email}</div>}</td>
                    <td>{c.origin ? <span className="badge">{c.origin}</span> : '—'}</td>
                    <td className="right num">{c.projects_count}</td>
                    <td className="right num nowrap">{brl(c.total_paid)}</td>
                    <td className="right num nowrap">{Number(c.total_pending) ? brl(c.total_pending) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {creating && <ClientForm onClose={() => setCreating(false)} onSaved={(c) => { setCreating(false); reload(); navigate(`/clientes/${c.id}`); }} />}
    </div>
  );
}
