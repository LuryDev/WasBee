// Peças de interface reutilizadas em todas as páginas.
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { initials, PROJECT_STATUS, STATUS_TONE, PAYMENT_STATUS, PAYMENT_TONE, TX_KIND, deadlineText, deadlineTone } from '../utils/format';
import { useApp } from '../context/AppContext';

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn ghost icon" onClick={onClose} aria-label="Fechar"><Icon name="x" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, full }) {
  return (
    <label className={`field ${full ? 'full' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

export function Avatar({ name, color, size = 30, online = false }) {
  return (
    <span className={`avatar ${online ? 'is-online' : ''}`} title={online ? `${name} (online)` : name}
      style={{ width: size, height: size, fontSize: size * 0.4, background: color || 'var(--color-primary)' }}>
      {initials(name)}
    </span>
  );
}

export const StatusBadge = ({ status }) => <span className={`badge ${STATUS_TONE[status]}`}>{PROJECT_STATUS[status]}</span>;
export const PayBadge = ({ status }) => <span className={`badge ${PAYMENT_TONE[status]}`}>{PAYMENT_STATUS[status]}</span>;
export function TxKindBadge({ kind }) {
  const tone = kind === 'income' ? 'green' : kind === 'investment' ? 'blue' : 'red';
  return <span className={`badge ${tone}`}>{TX_KIND[kind]}</span>;
}
export function DeadlineBadge({ date, status }) {
  if (!date) return <span className="muted">Sem prazo</span>;
  return <span className={`badge ${deadlineTone(date, status)}`} title={date}>{status === 'delivered' ? 'Entregue' : deadlineText(date)}</span>;
}

// Bolinha com a cor fixa do serviço (a mesma dos gráficos)
export function ServiceTag({ id, name }) {
  const { serviceColor } = useApp();
  return <span className="inline-field"><i className="dot" style={{ background: serviceColor(id) }} />{name}</span>;
}

export const Loading = () => <div className="spinner" aria-label="Carregando" />;
export const Empty = ({ children }) => <div className="empty">{children}</div>;

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key}
          className={`tab ${value === key ? 'active' : ''}`} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  );
}

export function Progress({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="inline-field" title={`${done} de ${total} etapas`}>
      <div className="progress" style={{ width: 70 }}><div style={{ width: `${pct}%` }} /></div>
      <span className="small muted num">{done}/{total}</span>
    </div>
  );
}

// Área para soltar/escolher arquivos
export function FileDrop({ onFiles, label = 'Arraste arquivos aqui ou clique para escolher', disabled }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} role="button" tabIndex={0}
      onClick={() => !disabled && input.current.click()}
      onKeyDown={(e) => e.key === 'Enter' && input.current.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}>
      <Icon name="clip" size={16} /> {disabled ? 'Enviando...' : label}
      <div className="small">PDF, imagens, documentos, planilhas e .zip</div>
      <input ref={input} type="file" multiple hidden
        accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.txt,.csv,.zip"
        onChange={(e) => { if (e.target.files.length) onFiles(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

// Fecha um menu suspenso ao clicar fora
export function useClickOutside(ref, onOutside) {
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) onOutside(); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [ref, onOutside]);
}
