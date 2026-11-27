// Calendário de prazos e entregas: prazos de projetos, prazos de etapas e vencimentos de pagamentos.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import Icon from '../components/Icon';
import { Empty, Loading } from '../components/ui';
import { brl, brDate, isoDate, MONTHS_FULL, PROJECT_STATUS, qs, today } from '../utils/format';

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// Classe e texto de cada tipo de evento
function describe(e) {
  if (e.type === 'project') return { cls: e.status === 'delivered' ? '' : e.date < today() && e.status !== 'paused' ? 'late' : '', icon: '🏁', text: `Entrega: ${e.label}` };
  if (e.type === 'step') return { cls: e.status === 'open' && e.date < today() ? 'late' : '', icon: e.status === 'done' ? '✔' : '•', text: e.label };
  const late = e.date < today();
  return { cls: late ? 'late' : e.kind === 'income' ? 'payment' : 'payable', icon: e.kind === 'income' ? '💰' : '💸', text: `${e.kind === 'income' ? 'Receber' : 'Pagar'} ${brl(e.amount)}: ${e.label}` };
}
const linkFor = (e) => (e.type === 'payment' ? `/financeiro?status=pending${e.kind === 'income' ? '&kind=income' : ''}` : `/projetos/${e.project_id}`);

export default function CalendarPage() {
  const { serviceColor } = useApp();
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selected, setSelected] = useState(today());
  const [show, setShow] = useState({ project: true, step: true, payment: true });

  // Grade de 6 semanas começando no domingo
  const days = useMemo(() => {
    const start = new Date(cursor);
    start.setDate(1 - start.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return isoDate(d); });
  }, [cursor]);
  const { data, loading } = useFetch(`/calendar${qs({ from: days[0], to: days[41] })}`);
  const events = (data ?? []).filter((e) => show[e.type]);
  const byDay = useMemo(() => {
    const m = {};
    events.forEach((e) => { (m[e.date] ||= []).push(e); });
    return m;
  }, [events]);
  const monthKey = isoDate(cursor).slice(0, 7);
  const monthEvents = events.filter((e) => e.date.startsWith(monthKey));
  const shift = (n) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1>Calendário</h1>
        <div className="actions">
          <button type="button" className="btn icon" onClick={() => shift(-1)} aria-label="Mês anterior"><Icon name="chevronLeft" /></button>
          <button type="button" className="btn" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(today()); }}>Hoje</button>
          <button type="button" className="btn icon" onClick={() => shift(1)} aria-label="Próximo mês"><Icon name="chevronRight" /></button>
          <h2 style={{ alignSelf: 'center', minWidth: 160 }}>{MONTHS_FULL[cursor.getMonth()]} {cursor.getFullYear()}</h2>
        </div>
      </div>
      <div className="inline">
        {[['project', 'Entregas de projetos'], ['step', 'Etapas'], ['payment', 'Pagamentos pendentes']].map(([k, label]) => (
          <label key={k} className="inline-field"><input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} /> {label}</label>
        ))}
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        {loading && !data ? <Loading /> : (
          <div className="cal">
            {WEEK.map((w) => <div key={w} className="cal-head">{w}</div>)}
            {days.map((d) => {
              const list = byDay[d] ?? [];
              const cls = [d.slice(0, 7) !== monthKey && 'other', d === today() && 'today', d === selected && 'selected'].filter(Boolean).join(' ');
              return (
                <div key={d} className={`cal-day ${cls}`} onClick={() => setSelected(d)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSelected(d)}>
                  <span className="day-num">{Number(d.slice(8))}</span>
                  {list.slice(0, 3).map((e) => {
                    const info = describe(e);
                    return (
                      <Link key={`${e.type}${e.id}`} to={linkFor(e)} className={`cal-event ${info.cls}`} title={info.text} onClick={(ev) => ev.stopPropagation()}>
                        {e.service_id && <i className="dot" style={{ background: serviceColor(e.service_id), width: 7, height: 7 }} />}
                        <span className="truncate">{info.text}</span>
                      </Link>
                    );
                  })}
                  {list.length > 3 && <div className="cal-more">+{list.length - 3} mais</div>}
                  {list.length > 0 && <div className="cal-dots">{list.slice(0, 6).map((e) => <i key={`${e.type}${e.id}`} />)}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h2>{selected.slice(0, 7) === monthKey ? `Dia ${brDate(selected)}` : 'Agenda do mês'}</h2>
          {selected.slice(0, 7) === monthKey && <div className="actions"><button type="button" className="btn sm" onClick={() => setSelected('')}>Ver mês inteiro</button></div>}
        </div>
        <ul className="list">
          {(() => {
            const list = selected.slice(0, 7) === monthKey ? (byDay[selected] ?? []) : monthEvents;
            if (!list.length) return <li className="empty">Nada marcado.</li>;
            return list.map((e) => {
              const info = describe(e);
              return (
                <li key={`${e.type}${e.id}`} className="list-item">
                  <span>{info.icon}</span>
                  <div className="grow">
                    <Link to={linkFor(e)} className="truncate" style={{ display: 'block' }}>{info.text}</Link>
                    <div className="small muted">{brDate(e.date)}{e.type === 'project' ? ` · ${PROJECT_STATUS[e.status]}` : ''}</div>
                  </div>
                  {info.cls === 'late' && <span className="badge red">Atrasado</span>}
                </li>
              );
            });
          })()}
        </ul>
      </div>
    </div>
  );
}
