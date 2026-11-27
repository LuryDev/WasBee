// Lista de anexos com miniatura, download e exclusão + área de envio.
import { useState } from 'react';
import { api, fileUrl } from '../api/client';
import { useApp } from '../context/AppContext';
import { brDateTime, fileSize } from '../utils/format';
import Icon from './Icon';
import { Empty, FileDrop } from './ui';

const isImage = (a) => /^image\//.test(a.mime_type || '');
const ext = (name) => (name.split('.').pop() || '').slice(0, 4).toUpperCase();

export function AttachmentList({ items, onChange, canDelete = true }) {
  const { toast, toastError } = useApp();
  const remove = async (a) => {
    if (!window.confirm(`Excluir o anexo "${a.file_name}"?`)) return;
    try { await api.del(`/attachments/${a.id}`); toast('Anexo excluído'); onChange?.(); } catch (e) { toastError(e); }
  };
  if (!items?.length) return <Empty>Nenhum anexo ainda.</Empty>;
  return (
    <div className="attachments">
      {items.map((a) => (
        <div key={a.id} className="attachment">
          {isImage(a)
            ? <a href={fileUrl(a.id, true)} target="_blank" rel="noreferrer"><img src={fileUrl(a.id, true)} alt={a.file_name} /></a>
            : <span className="file-icon">{ext(a.file_name)}</span>}
          <div className="grow" style={{ flex: 1, minWidth: 0 }}>
            <div className="truncate">{a.file_name}</div>
            <div className="small muted">{fileSize(a.size_bytes)} · {brDateTime(a.created_at)}{a.uploaded_by_name ? ` · ${a.uploaded_by_name}` : ''}</div>
          </div>
          {(isImage(a) || /pdf/.test(a.mime_type || '')) && (
            <a className="btn sm ghost icon" href={fileUrl(a.id, true)} target="_blank" rel="noreferrer" title="Abrir"><Icon name="external" size={16} /></a>
          )}
          <a className="btn sm ghost icon" href={fileUrl(a.id)} title="Baixar"><Icon name="download" size={16} /></a>
          {canDelete && <button type="button" className="btn sm ghost icon danger" onClick={() => remove(a)} title="Excluir"><Icon name="trash" size={16} /></button>}
        </div>
      ))}
    </div>
  );
}

// Envio + lista, para projetos, clientes e comprovantes
export function AttachmentsPanel({ uploadUrl, items, onChange }) {
  const { toast, toastError } = useApp();
  const [busy, setBusy] = useState(false);
  const send = async (files) => {
    setBusy(true);
    try { await api.upload(uploadUrl, files); toast('Arquivo(s) enviado(s)'); onChange?.(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <FileDrop onFiles={send} disabled={busy} />
      <AttachmentList items={items} onChange={onChange} />
    </div>
  );
}
