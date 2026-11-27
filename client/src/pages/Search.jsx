// Resultado da busca global (topo da tela).
import { Link, useSearchParams } from 'react-router-dom';
import { useFetch } from '../hooks/useFetch';
import { Empty, Loading, StatusBadge, TxKindBadge } from '../components/ui';
import { brl, brDate, brDateTime, qs } from '../utils/format';

function Group({ title, items, render }) {
  if (!items?.length) return null;
  return (
    <div className="card">
      <div className="card-head"><h2>{title}</h2><span className="badge">{items.length}</span></div>
      <ul className="list">{items.map(render)}</ul>
    </div>
  );
}

export default function Search() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const { data, loading } = useFetch(`/search${qs({ q })}`);
  if (loading && !data) return <Loading />;
  const total = data ? Object.values(data).reduce((s, l) => s + l.length, 0) : 0;
  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}><h1>Busca: “{q}”</h1></div>
      {!total && <div className="card"><Empty>Nada encontrado. Tente outra palavra (mínimo 2 letras).</Empty></div>}
      <Group title="Projetos" items={data?.projects} render={(p) => (
        <li key={p.id} className="list-item"><div className="grow"><Link to={`/projetos/${p.id}`}>{p.title}</Link><div className="small muted">{p.client_name} · prazo {brDate(p.deadline)}</div></div><StatusBadge status={p.status} /></li>
      )} />
      <Group title="Clientes" items={data?.clients} render={(c) => (
        <li key={c.id} className="list-item"><div className="grow"><Link to={`/clientes/${c.id}`}>{c.name}</Link><div className="small muted">{[c.company, c.email, c.phone].filter(Boolean).join(' · ')}</div></div></li>
      )} />
      <Group title="Financeiro" items={data?.transactions} render={(t) => (
        <li key={t.id} className="list-item"><TxKindBadge kind={t.kind} /><div className="grow"><Link to={`/financeiro${qs({ q })}`}>{t.description}</Link><div className="small muted">{brDate(t.ref_date)} · {t.status === 'paid' ? 'pago' : 'pendente'}</div></div><span className="num">{brl(t.amount)}</span></li>
      )} />
      <Group title="Mensagens do chat" items={data?.messages} render={(m) => (
        <li key={m.id} className="list-item"><div className="grow"><Link to={`/chat/${m.channel_id}`}>#{m.channel_name}</Link> · <b>{m.author_name}</b><div className="small muted truncate">{m.body}</div></div><span className="small muted">{brDateTime(m.created_at)}</span></li>
      )} />
      <Group title="Serviços" items={data?.services} render={(s) => (
        <li key={s.id} className="list-item"><Link to={`/servicos/${s.slug}`}>{s.name}</Link></li>
      )} />
      <Group title="Equipe" items={data?.members} render={(m) => (
        <li key={m.id} className="list-item"><Link to="/equipe">{m.name}</Link><span className="muted">{m.job_title}</span></li>
      )} />
    </div>
  );
}
