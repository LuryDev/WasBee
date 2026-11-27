// Dashboard: dinheiro (entradas, investimentos/despesas, saldo), receita por serviço e mês,
// projetos por status, prazos próximos e últimas movimentações.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import { HBarList, Legend, StackedBarChart, StackedBarTable } from '../components/charts';
import Icon from '../components/Icon';
import { DeadlineBadge, Empty, Loading, StatusBadge, TxKindBadge } from '../components/ui';
import { brl, brDate, OTHER_COLOR, PROJECT_STATUS, qs, STATUS_ORDER, today } from '../utils/format';

const PERIODS = {
  '12m': 'Últimos 12 meses',
  year: 'Este ano',
  month: 'Este mês',
  all: 'Todo o período',
};
function periodRange(p) {
  const t = today();
  const [y, m] = t.split('-');
  if (p === 'year') return { from: `${y}-01-01`, to: t };
  if (p === 'month') return { from: `${y}-${m}-01`, to: t };
  if (p === 'all') return { from: '2020-01-01', to: t };
  return {}; // padrão da API: últimos 12 meses
}

export default function Dashboard() {
  const { services, serviceColor } = useApp();
  const navigate = useNavigate();
  const [period, setPeriod] = useState('12m');
  const [asTable, setAsTable] = useState(false);
  const { data, loading, error } = useFetch(`/dashboard${qs(periodRange(period))}`);

  // Séries do gráfico: um por serviço que teve receita (até 8; o resto vira "Outros")
  const chart = useMemo(() => {
    if (!data) return null;
    const colorOf = (id) => (id ? serviceColor(Number(id)) : OTHER_COLOR);
    const nameOf = (id) => services.find((s) => s.id === Number(id))?.name ?? 'Sem serviço';
    const used = [...new Set(data.revenue_by_month.map((r) => r.service_id ?? 0))];
    const series = used
      .map((id) => ({ key: String(id), name: nameOf(id), color: colorOf(id), color_is_other: colorOf(id) === OTHER_COLOR }))
      .sort((a, b) => Number(a.key) - Number(b.key));
    // agrupa tudo que caiu no cinza em uma só série "Outros"
    const main = series.filter((s) => !s.color_is_other);
    const others = series.filter((s) => s.color_is_other);
    const finalSeries = others.length ? [...main, { key: 'other', name: 'Outros', color: OTHER_COLOR }] : main;
    const otherKeys = new Set(others.map((o) => o.key));
    const rows = data.revenue_by_month.map((r) => {
      const key = String(r.service_id ?? 0);
      return { month: r.month, key: otherKeys.has(key) ? 'other' : key, total: r.total };
    });
    return { series: finalSeries, rows };
  }, [data, services, serviceColor]);

  if (loading && !data) return <Loading />;
  if (error) return <Empty>{error}</Empty>;
  const { totals, pending, counts } = data;
  const statusCount = Object.fromEntries(data.projects_by_status.map((s) => [s.status, Number(s.count)]));

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Dashboard</h1>
        <div className="actions">
          <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Período">
            {Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card stat"><div className="label">Entradas</div><div className="value success-text">{brl(totals.income)}</div><div className="sub">recebido no período</div></div>
        <div className="card stat"><div className="label">Investimentos</div><div className="value">{brl(totals.investment)}</div><div className="sub">pago no período</div></div>
        <div className="card stat"><div className="label">Despesas</div><div className="value danger-text">{brl(totals.expense)}</div><div className="sub">pago no período</div></div>
        <div className="card stat highlight"><div className="label">Saldo</div><div className="value">{brl(totals.balance)}</div><div className="sub">entradas − investimentos − despesas</div></div>
      </div>

      <div className="grid grid-4">
        <Link to="/financeiro?status=pending&kind=income" className="card stat" style={{ color: 'inherit' }}>
          <div className="label">A receber</div><div className="value">{brl(pending.receivable)}</div>
          <div className={`sub ${pending.receivable_overdue > 0 ? 'danger-text' : ''}`}>{brl(pending.receivable_overdue)} em atraso</div>
        </Link>
        <Link to="/financeiro?status=pending" className="card stat" style={{ color: 'inherit' }}>
          <div className="label">A pagar</div><div className="value">{brl(pending.payable)}</div><div className="sub">despesas e investimentos pendentes</div>
        </Link>
        <Link to="/projetos?status=approved,in_progress,in_review" className="card stat" style={{ color: 'inherit' }}>
          <div className="label">Projetos ativos</div><div className="value">{counts.active_projects}</div><div className="sub">aprovados, em andamento ou revisão</div>
        </Link>
        <Link to="/projetos?status=quote" className="card stat" style={{ color: 'inherit' }}>
          <div className="label">Orçamentos abertos</div><div className="value">{counts.open_quotes}</div><div className="sub">{counts.clients} clientes cadastrados</div>
        </Link>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Receita por serviço e por mês</h2>
          <div className="actions">
            <button type="button" className="btn sm" onClick={() => setAsTable((v) => !v)}>
              <Icon name={asTable ? 'chart' : 'table'} size={15} /> {asTable ? 'Ver gráfico' : 'Ver tabela'}
            </button>
          </div>
        </div>
        <div className="card-body">
          {!chart.rows.length ? <Empty>Nenhuma entrada paga no período.</Empty> : asTable
            ? <StackedBarTable months={data.months} series={chart.series} rows={chart.rows} />
            : (<><Legend series={chart.series} /><StackedBarChart months={data.months} series={chart.series} rows={chart.rows} /></>)}
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h2>Receita por serviço</h2><span className="muted small">no período</span></div>
          <div className="card-body">
            {data.revenue_by_service.length ? (
              <HBarList items={data.revenue_by_service.map((s) => ({
                key: s.service_id ?? 0, label: s.name ?? 'Sem serviço', value: s.total,
                color: s.service_id ? serviceColor(s.service_id) : OTHER_COLOR,
              }))} />
            ) : <Empty>Sem receita no período.</Empty>}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Projetos por status</h2></div>
          <div className="card-body">
            <HBarList format={(v) => `${v}`} onClick={(it) => navigate(`/projetos?status=${it.key}`)}
              items={STATUS_ORDER.map((s) => ({ key: s, label: PROJECT_STATUS[s], value: statusCount[s] || 0, color: 'var(--color-primary)' }))} />
          </div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h2>Prazos próximos</h2><span className="muted small">atrasados e próximos 14 dias</span>
            <div className="actions"><Link to="/calendario" className="btn sm">Calendário</Link></div></div>
          <ul className="list">
            {!data.deadlines.length && <li className="empty">Nenhum prazo nos próximos dias. 🎉</li>}
            {data.deadlines.map((p) => (
              <li key={p.id} className="list-item">
                <i className="dot" style={{ background: serviceColor(p.service_id) }} />
                <div className="grow">
                  <Link to={`/projetos/${p.id}`} className="truncate" style={{ display: 'block' }}>{p.title}</Link>
                  <div className="small muted truncate">{p.client_name} · {brDate(p.deadline)}</div>
                </div>
                <StatusBadge status={p.status} />
                <DeadlineBadge date={p.deadline} status={p.status} />
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="card-head"><h2>Últimas movimentações</h2>
            <div className="actions"><Link to="/financeiro" className="btn sm">Financeiro</Link></div></div>
          <ul className="list">
            {!data.latest.length && <li className="empty">Nada registrado ainda.</li>}
            {data.latest.map((t) => (
              <li key={t.id} className="list-item">
                <TxKindBadge kind={t.kind} />
                <div className="grow">
                  <div className="truncate">{t.description}</div>
                  <div className="small muted truncate">{brDate(t.ref_date)}{t.client_name ? ` · ${t.client_name}` : ''}{t.status === 'pending' ? ' · pendente' : ''}</div>
                </div>
                <b className={`num nowrap ${t.kind === 'income' ? 'success-text' : 'danger-text'}`}>{t.kind === 'income' ? '+' : '−'} {brl(t.amount)}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
