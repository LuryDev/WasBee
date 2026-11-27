// Financeiro: entradas, investimentos e despesas com filtros (período, serviço, cliente), exportação e mensalidades.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { RecurringForm, TransactionForm } from '../components/forms';
import Icon from '../components/Icon';
import { Empty, Loading, Tabs, TxKindBadge } from '../components/ui';
import { brl, brDate, PAYMENT_METHOD, qs, today, TX_KIND } from '../utils/format';

// Atalhos de período → { from, to }
function preset(p) {
  const t = today();
  const [y, m] = t.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = (yy, mm) => new Date(yy, mm, 0).getDate();
  if (p === 'this_month') return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${lastDay(y, m)}` };
  if (p === 'last_month') { const yy = m === 1 ? y - 1 : y; const mm = m === 1 ? 12 : m - 1; return { from: `${yy}-${pad(mm)}-01`, to: `${yy}-${pad(mm)}-${lastDay(yy, mm)}` }; }
  if (p === 'this_year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  return { from: '', to: '' };
}

function Transactions() {
  const { services, toast, toastError } = useApp();
  const [params, setParams] = useSearchParams();
  const { data: clients } = useFetch('/clients');
  const [form, setForm] = useState(null);
  const f = {
    from: params.get('from') ?? '', to: params.get('to') ?? '', kind: params.get('kind') ?? '', status: params.get('status') ?? '',
    service_id: params.get('service_id') ?? '', client_id: params.get('client_id') ?? '', q: params.get('q') ?? '',
  };
  const set = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };
  const query = qs(f);
  const { data, loading, reload } = useFetch(`/finance/transactions${query}`);

  const pay = async (t) => {
    try { await api.post(`/finance/transactions/${t.id}/pay`); toast('Marcado como pago'); reload(); } catch (e) { toastError(e); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Excluir "${t.description}" (${brl(t.amount)})?`)) return;
    try { await api.del(`/finance/transactions/${t.id}`); toast('Movimentação excluída'); reload(); } catch (e) { toastError(e); }
  };
  const s = data?.summary;

  return (
    <div className="stack">
      <div className="filters" style={{ marginBottom: 0 }}>
        <select aria-label="Período" value="" onChange={(e) => e.target.value && set(preset(e.target.value))}>
          <option value="">Período rápido...</option>
          <option value="this_month">Este mês</option>
          <option value="last_month">Mês passado</option>
          <option value="this_year">Este ano</option>
          <option value="all">Tudo</option>
        </select>
        <input type="date" aria-label="De" value={f.from} onChange={(e) => set({ from: e.target.value })} />
        <input type="date" aria-label="Até" value={f.to} onChange={(e) => set({ to: e.target.value })} />
        <select aria-label="Tipo" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Todos os tipos</option>
          {Object.entries(TX_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Situação" value={f.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Pago e pendente</option>
          <option value="paid">Só pagos</option>
          <option value="pending">Só pendentes</option>
        </select>
        <select aria-label="Serviço" value={f.service_id} onChange={(e) => set({ service_id: e.target.value })}>
          <option value="">Todos os serviços</option>
          {services.map((sv) => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
        </select>
        <select aria-label="Cliente" value={f.client_id} onChange={(e) => set({ client_id: e.target.value })}>
          <option value="">Todos os clientes</option>
          {(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input type="search" placeholder="Buscar descrição..." value={f.q} onChange={(e) => set({ q: e.target.value })} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>O período usa a data do pagamento; para o que ainda está pendente, a data de vencimento.</p>

      {s && (
        <div className="grid grid-4">
          <div className="card stat"><div className="label">Entradas pagas</div><div className="value success-text">{brl(s.income)}</div><div className="sub">+ {brl(s.receivable)} a receber</div></div>
          <div className="card stat"><div className="label">Investimentos pagos</div><div className="value">{brl(s.investment)}</div></div>
          <div className="card stat"><div className="label">Despesas pagas</div><div className="value danger-text">{brl(s.expense)}</div><div className="sub">+ {brl(s.payable)} a pagar</div></div>
          <div className="card stat highlight"><div className="label">Saldo do filtro</div><div className="value">{brl(s.balance)}</div><div className="sub">{s.count} movimentação(ões)</div></div>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h2>Movimentações</h2>
          <div className="actions">
            <a className="btn sm" href={`/api/finance/transactions/export.csv${query}`}><Icon name="download" size={15} /> CSV</a>
            <a className="btn sm" href={`/api/finance/transactions/export.pdf${query}`}><Icon name="download" size={15} /> PDF</a>
            <button type="button" className="btn sm primary" onClick={() => setForm({})}><Icon name="plus" size={15} /> Nova</button>
          </div>
        </div>
        {loading && !data ? <Loading /> : !data?.items.length ? <Empty>Nenhuma movimentação no filtro.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th className="hide-mobile">Serviço / Cliente</th><th>Situação</th><th className="right">Valor</th><th /></tr></thead>
              <tbody>
                {data.items.map((t) => {
                  const late = t.status === 'pending' && t.due_date < today();
                  return (
                    <tr key={t.id}>
                      <td className="nowrap">{brDate(t.ref_date)}</td>
                      <td>
                        {t.description}
                        <div className="small muted">
                          {[t.category, t.project_title, PAYMENT_METHOD[t.payment_method]].filter(Boolean).join(' · ')}
                          {Number(t.attachments_count) > 0 && <> · <Icon name="clip" size={12} /> {t.attachments_count}</>}
                        </div>
                      </td>
                      <td><TxKindBadge kind={t.kind} /></td>
                      <td className="hide-mobile">{t.service_name ?? '—'}<div className="small muted">{t.client_name ?? ''}</div></td>
                      <td>{t.status === 'paid' ? <span className="badge green">Pago</span> : <span className={`badge ${late ? 'red' : 'yellow'}`}>{late ? 'Atrasado' : 'Pendente'}</span>}</td>
                      <td className={`right num nowrap ${t.kind === 'income' ? 'success-text' : 'danger-text'}`}>{t.kind === 'income' ? '+' : '−'} {brl(t.amount)}</td>
                      <td className="actions">
                        {t.status === 'pending' && <button type="button" className="btn sm" onClick={() => pay(t)} title="Marcar como pago"><Icon name="check" size={14} /></button>}
                        <button type="button" className="btn sm ghost icon" onClick={() => setForm({ transaction: t })} title="Editar"><Icon name="edit" size={15} /></button>
                        <button type="button" className="btn sm ghost icon danger" onClick={() => remove(t)} title="Excluir"><Icon name="trash" size={15} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {form && <TransactionForm {...form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    </div>
  );
}

function Recurring() {
  const { toast, toastError } = useApp();
  const { data, loading, reload } = useFetch('/recurring');
  const [form, setForm] = useState(null);
  const run = async () => {
    try { const r = await api.post('/recurring/run'); toast(r.created ? `${r.created} mensalidade(s) gerada(s)` : 'Tudo em dia, nada novo para gerar'); reload(); } catch (e) { toastError(e); }
  };
  const toggle = async (c) => {
    try { await api.put(`/recurring/${c.id}`, { active: !c.active }); reload(); } catch (e) { toastError(e); }
  };
  const remove = async (c) => {
    if (!window.confirm(`Excluir a mensalidade "${c.description}"? As cobranças já geradas continuam no financeiro.`)) return;
    try { await api.del(`/recurring/${c.id}`); reload(); } catch (e) { toastError(e); }
  };
  const monthly = (data ?? []).filter((c) => c.active).reduce((s, c) => s + Number(c.amount), 0);

  return (
    <div className="stack">
      <div className="card card-pad small muted">
        Cada mensalidade ativa gera automaticamente uma <b>entrada pendente</b> por mês no dia do vencimento (aparece no financeiro, no calendário e nos avisos).
        Quando o cliente pagar, marque como paga no financeiro. Receita mensal recorrente: <b className="num">{brl(monthly)}</b>.
      </div>
      <div className="card">
        <div className="card-head">
          <h2>Mensalidades</h2>
          <div className="actions">
            <button type="button" className="btn sm" onClick={run}><Icon name="repeat" size={15} /> Gerar agora</button>
            <button type="button" className="btn sm primary" onClick={() => setForm({})}><Icon name="plus" size={15} /> Nova</button>
          </div>
        </div>
        {loading && !data ? <Loading /> : !data?.length ? <Empty>Nenhuma mensalidade cadastrada.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Cliente</th><th>Descrição</th><th className="right">Valor</th><th>Vence</th><th>Última gerada</th><th>Pendentes</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id}>
                    <td><b>{c.client_name}</b>{c.project_title && <div className="small muted">{c.project_title}</div>}</td>
                    <td>{c.description}<div className="small muted">{c.service_name ?? ''}</div></td>
                    <td className="right num nowrap">{brl(c.amount)}</td>
                    <td className="nowrap">todo dia {c.day_of_month}</td>
                    <td>{brDate(c.last_generated)}</td>
                    <td>{Number(c.pending_count) > 0 ? <span className="badge yellow">{c.pending_count}</span> : '—'}</td>
                    <td><button type="button" className={`badge ${c.active ? 'green' : ''}`} style={{ border: 'none', cursor: 'pointer' }} onClick={() => toggle(c)} title="Clique para ativar/pausar">{c.active ? 'Ativa' : 'Pausada'}</button></td>
                    <td className="actions">
                      <button type="button" className="btn sm ghost icon" onClick={() => setForm({ charge: c })} title="Editar"><Icon name="edit" size={15} /></button>
                      <button type="button" className="btn sm ghost icon danger" onClick={() => remove(c)} title="Excluir"><Icon name="trash" size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {form && <RecurringForm {...form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    </div>
  );
}

export default function Finance() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'recurring' ? 'recurring' : 'tx';
  return (
    <div>
      <div className="page-head"><h1>Financeiro</h1></div>
      <Tabs value={tab} onChange={(t) => setParams(t === 'recurring' ? { tab: 'recurring' } : {})} tabs={[['tx', 'Movimentações'], ['recurring', 'Mensalidades']]} />
      {tab === 'tx' ? <Transactions /> : <Recurring />}
    </div>
  );
}
