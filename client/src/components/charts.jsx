// Gráficos em SVG puro (sem biblioteca): barras empilhadas por mês e barras horizontais.
// Regras: cor fixa por serviço, legenda sempre, dica ao passar o mouse e opção de ver em tabela.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { brl, brlShort, monthLabel } from '../utils/format';

// Escala "bonita" do eixo Y (0, 1.000, 2.000...)
function niceMax(v) {
  if (v <= 0) return 100;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

/**
 * months: ['2026-01', ...]; series: [{ key, name, color }]; rows: [{ month, key, total }]
 */
export function StackedBarChart({ months, series, rows }) {
  const wrap = useRef(null);
  const [tip, setTip] = useState(null);
  // Mede a largura real para o texto e as barras não "esticarem" em telas largas
  const [W, setW] = useState(720);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(300, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 260; const PAD = { l: 64, r: 8, t: 10, b: 28 };
  const value = useMemo(() => {
    const m = {};
    rows.forEach((r) => { m[`${r.month}|${r.key}`] = (m[`${r.month}|${r.key}`] || 0) + Number(r.total); });
    return m;
  }, [rows]);
  const totals = months.map((mo) => series.reduce((s, se) => s + (value[`${mo}|${se.key}`] || 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const plotW = W - PAD.l - PAD.r; const plotH = H - PAD.t - PAD.b;
  const band = plotW / Math.max(months.length, 1);
  const barW = Math.min(24, band * 0.6);
  const y = (v) => PAD.t + plotH - (v / max) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = Math.max(1, Math.ceil(months.length / Math.max(1, Math.floor(plotW / 56)))); // rótulos não se encostam

  const showTip = (e, i) => {
    const box = wrap.current.getBoundingClientRect();
    setTip({ i, x: e.clientX - box.left, y: e.clientY - box.top - 12 });
  };

  return (
    <div className="chart-wrap" ref={wrap} onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Receita por serviço e por mês">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth="1" />
            <text className="chart-axis" x={PAD.l - 8} y={y(t) + 4} textAnchor="end">{brlShort(t)}</text>
          </g>
        ))}
        {months.map((mo, i) => {
          const cx = PAD.l + band * i + band / 2;
          let acc = 0;
          const segs = series.map((se) => ({ se, v: value[`${mo}|${se.key}`] || 0 })).filter((s) => s.v > 0);
          return (
            <g key={mo}>
              {segs.map(({ se, v }, si) => {
                const y0 = y(acc); acc += v; const y1 = y(acc);
                const h = Math.max(0, y0 - y1 - (si > 0 ? 2 : 0)); // 2px de espaço entre segmentos
                const top = si === segs.length - 1;
                const x = cx - barW / 2; const yy = y1;
                // Só o topo da pilha tem cantos arredondados; a base fica reta
                const r = top ? Math.min(4, h, barW / 2) : 0;
                const d = `M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${yy + h} Z`;
                return <path key={se.key} d={d} fill={se.color} />;
              })}
              {/* área de toque maior que a barra */}
              <rect x={PAD.l + band * i} y={PAD.t} width={band} height={plotH} fill="transparent"
                onMouseMove={(e) => showTip(e, i)} onClick={(e) => showTip(e, i)} />
              {i % labelEvery === 0 && <text className="chart-axis" x={cx} y={H - 8} textAnchor="middle">{monthLabel(mo)}</text>}
            </g>
          );
        })}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="var(--color-border)" />
      </svg>
      {tip && (
        <div className="chart-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{monthLabel(months[tip.i])}</strong>
          {series.filter((se) => value[`${months[tip.i]}|${se.key}`]).map((se) => (
            <div className="row" key={se.key}>
              <span className="inline-field"><i className="dot" style={{ background: se.color }} />{se.name}</span>
              <span className="num">{brl(value[`${months[tip.i]}|${se.key}`])}</span>
            </div>
          ))}
          <div className="row" style={{ borderTop: '1px solid var(--color-border)', marginTop: 4, paddingTop: 4 }}>
            <b>Total</b><b className="num">{brl(totals[tip.i])}</b>
          </div>
        </div>
      )}
    </div>
  );
}

export function StackedBarTable({ months, series, rows }) {
  const get = (mo, key) => rows.filter((r) => r.month === mo && r.key === key).reduce((s, r) => s + Number(r.total), 0);
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Mês</th>{series.map((s) => <th key={s.key} className="right">{s.name}</th>)}<th className="right">Total</th></tr></thead>
        <tbody>
          {months.map((mo) => {
            const vals = series.map((s) => get(mo, s.key));
            return (
              <tr key={mo}>
                <td>{monthLabel(mo)}</td>
                {vals.map((v, i) => <td key={series[i].key} className="right num">{v ? brl(v) : '—'}</td>)}
                <td className="right num"><b>{brl(vals.reduce((a, b) => a + b, 0))}</b></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Legend({ series }) {
  return (
    <div className="chart-legend">
      {series.map((s) => <span key={s.key}><i className="dot" style={{ background: s.color }} />{s.name}</span>)}
    </div>
  );
}

// Barras horizontais com rótulo e valor ao lado (uma linha por item)
export function HBarList({ items, format = brl, onClick }) {
  const max = Math.max(1, ...items.map((i) => Number(i.value)));
  return (
    <div>
      {items.map((it) => (
        <div key={it.key} className="hbar-row" role={onClick ? 'button' : undefined} style={onClick ? { cursor: 'pointer' } : undefined}
          onClick={onClick ? () => onClick(it) : undefined} title={`${it.label}: ${format(it.value)}`}>
          <span className="truncate">{it.label}</span>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(Number(it.value) / max) * 100}%`, background: it.color || 'var(--chart-1)' }} />
          </div>
          <span className="num small" style={{ minWidth: 70, textAlign: 'right' }}>{format(it.value)}</span>
        </div>
      ))}
    </div>
  );
}
