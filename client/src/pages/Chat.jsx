// Chat da equipe: canal geral, um por serviço e um por projeto. Anexos e menções com @.
// Novas mensagens chegam a cada 6 segundos (polling), só enquanto o chat está aberto e a aba visível.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fileUrl } from '../api/client';
import { useApp } from '../context/AppContext';
import { useInterval } from '../hooks/useFetch';
import Icon from '../components/Icon';
import { Avatar, Empty, Loading } from '../components/ui';
import { brDate, brTime, fileSize, isoDate, today } from '../utils/format';

const GROUPS = [['general', 'Geral'], ['service', 'Serviços'], ['project', 'Projetos']];

function ChannelList({ channels, activeId }) {
  const navigate = useNavigate();
  const { serviceColor } = useApp();
  const [showDone, setShowDone] = useState(false);
  return (
    <div className="chat-channels">
      {GROUPS.map(([kind, label]) => {
        let list = channels.filter((c) => c.kind === kind);
        const done = kind === 'project' ? list.filter((c) => c.project_status === 'delivered') : [];
        if (kind === 'project' && !showDone) list = list.filter((c) => c.project_status !== 'delivered');
        if (!list.length && !done.length) return null;
        return (
          <Fragment key={kind}>
            <div className="chat-group">{label}</div>
            {list.map((c) => (
              <div key={c.id} role="button" tabIndex={0}
                className={`chat-channel ${c.id === activeId ? 'active' : ''} ${Number(c.unread) ? 'unread' : ''}`}
                onClick={() => navigate(`/chat/${c.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/chat/${c.id}`)}>
                {kind === 'general' ? '#' : <i className="nav-dot" style={{ background: kind === 'service' ? serviceColor(c.service_id) : 'var(--color-text-muted)' }} />}
                <span className="truncate" style={{ flex: 1 }}>{c.name}</span>
                {Number(c.unread) > 0 && <span className="badge-count">{c.unread}</span>}
              </div>
            ))}
            {kind === 'project' && done.length > 0 && (
              <button type="button" className="btn ghost sm" style={{ margin: '4px 10px' }} onClick={() => setShowDone((v) => !v)}>
                {showDone ? 'Esconder entregues' : `Mostrar entregues (${done.length})`}
              </button>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

// Destaca @menções no texto
function MessageText({ text, members, me }) {
  const names = members.map((m) => m.name).sort((a, b) => b.length - a.length);
  if (!text) return null;
  const escaped = [...names, 'todos'].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(@(?:${escaped.join('|')}))`, 'gi');
  return (
    <div className="msg-text">
      {text.split(re).map((part, i) => {
        // com um grupo de captura no split, as posições ímpares são exatamente as menções
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        const isMe = me && (part.slice(1).toLowerCase() === me.name.toLowerCase() || part.toLowerCase() === '@todos');
        return <span key={i} className={`mention ${isMe ? 'me' : ''}`}>{part}</span>;
      })}
    </div>
  );
}

function Composer({ channelId, onSent }) {
  const { activeMembers, member, toastError } = useApp();
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [mentionIds, setMentionIds] = useState([]);
  const [query, setQuery] = useState(null); // texto depois do @ que está sendo digitado
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const area = useRef(null);
  const fileInput = useRef(null);

  const suggestions = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    const list = activeMembers.filter((m) => m.id !== member?.id && m.name.toLowerCase().includes(q)).slice(0, 6);
    if ('todos'.startsWith(q)) list.push({ id: 'todos', name: 'todos', job_title: 'Avisa a equipe inteira' });
    return list;
  }, [query, activeMembers, member]);

  const onChange = (e) => {
    const v = e.target.value;
    setText(v);
    const upto = v.slice(0, e.target.selectionStart);
    const m = upto.match(/(?:^|\s)@([^\s@]{0,30})$/);
    setQuery(m ? m[1] : null);
    setSel(0);
  };
  const pick = (m) => {
    const pos = area.current.selectionStart;
    const before = text.slice(0, pos).replace(/@([^\s@]{0,30})$/, `@${m.name} `);
    setText(before + text.slice(pos));
    if (m.id !== 'todos') setMentionIds((ids) => [...new Set([...ids, m.id])]);
    setQuery(null);
    setTimeout(() => { area.current.focus(); area.current.selectionStart = area.current.selectionEnd = before.length; }, 0);
  };
  const send = async () => {
    if (busy || (!text.trim() && !files.length)) return;
    setBusy(true);
    try {
      const msg = await api.upload(`/chat/channels/${channelId}/messages`, files, { body: text, mention_ids: mentionIds });
      setText(''); setFiles([]); setMentionIds([]); setQuery(null);
      onSent(msg);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const onKeyDown = (e) => {
    if (suggestions.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % suggestions.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(suggestions[sel]); return; }
      if (e.key === 'Escape') { setQuery(null); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  return (
    <div className="chat-composer"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); setFiles((f) => [...f, ...e.dataTransfer.files]); }}>
      {suggestions.length > 0 && (
        <div className="mention-pop">
          {suggestions.map((m, i) => (
            <button key={m.id} type="button" className={i === sel ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
              {m.id === 'todos' ? <b>@todos</b> : <Avatar name={m.name} color={m.avatar_color} size={22} />}
              <span>{m.id === 'todos' ? '' : m.name} <span className="small muted">{m.job_title}</span></span>
            </button>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="msg-files" style={{ marginBottom: 8, marginTop: 0 }}>
          {files.map((f, i) => (
            <span key={`${f.name}${i}`} className="file-chip">
              <span className="truncate">{f.name}</span>
              <button type="button" className="btn ghost sm icon" style={{ height: 20, width: 20 }} onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remover"><Icon name="x" size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="inline" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
        <button type="button" className="btn icon" onClick={() => fileInput.current.click()} title="Anexar arquivo"><Icon name="clip" /></button>
        <input ref={fileInput} type="file" multiple hidden
          accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.txt,.csv,.zip"
          onChange={(e) => { setFiles((f) => [...f, ...e.target.files]); e.target.value = ''; }} />
        <textarea ref={area} rows={1} value={text} onChange={onChange} onKeyDown={onKeyDown}
          placeholder="Escreva uma mensagem... use @ para mencionar alguém (Enter envia, Shift+Enter quebra linha)" />
        <button type="button" className="btn primary icon" onClick={send} disabled={busy} title="Enviar"><Icon name="send" /></button>
      </div>
    </div>
  );
}

function Room({ channel, onRead }) {
  const { activeMembers, members, member, toastError } = useApp();
  const [messages, setMessages] = useState(null);
  const [hasOlder, setHasOlder] = useState(true);
  const box = useRef(null);
  const stick = useRef(true); // rola para o fim só se a pessoa já estiver lá embaixo

  const scrollEnd = () => setTimeout(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, 0);
  const markRead = useCallback(() => { api.post(`/chat/channels/${channel.id}/read`).then(onRead).catch(() => {}); }, [channel.id, onRead]);

  useEffect(() => {
    setMessages(null); setHasOlder(true); stick.current = true;
    api.get(`/chat/channels/${channel.id}/messages`).then((m) => { setMessages(m); setHasOlder(m.length >= 50); scrollEnd(); markRead(); }).catch(toastError);
  }, [channel.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const poll = useCallback(async () => {
    if (!messages) return;
    const last = messages[messages.length - 1]?.id ?? 0;
    try {
      const fresh = await api.get(`/chat/channels/${channel.id}/messages?after=${last}`);
      if (fresh.length) {
        setMessages((m) => [...m, ...fresh.filter((f) => !m.some((x) => x.id === f.id))]);
        if (stick.current) scrollEnd();
        markRead();
      }
    } catch { /* tenta de novo no próximo ciclo */ }
  }, [messages, channel.id, markRead]);
  useInterval(poll, 6000);

  const loadOlder = async () => {
    const first = messages[0]?.id;
    const older = await api.get(`/chat/channels/${channel.id}/messages?before=${first}`);
    setHasOlder(older.length >= 50);
    const prevH = box.current.scrollHeight;
    setMessages((m) => [...older, ...m]);
    setTimeout(() => { box.current.scrollTop = box.current.scrollHeight - prevH; }, 0);
  };
  const remove = async (m) => {
    if (!window.confirm('Apagar esta mensagem?')) return;
    try { await api.del(`/chat/messages/${m.id}`); setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, deleted: true, body: '', attachments: [] } : x))); } catch (e) { toastError(e); }
  };
  const edit = async (m) => {
    const body = window.prompt('Editar mensagem:', m.body);
    if (body === null || !body.trim()) return;
    try { const u = await api.put(`/chat/messages/${m.id}`, { body }); setMessages((list) => list.map((x) => (x.id === m.id ? u : x))); } catch (e) { toastError(e); }
  };

  let lastDay = null;
  return (
    <div className="chat-room">
      <div className="chat-room-head">
        <Link to="/chat" className="btn ghost icon chat-back" aria-label="Voltar"><Icon name="chevronLeft" /></Link>
        <h2 className="truncate">{channel.kind === 'general' ? '# ' : ''}{channel.name}</h2>
        {channel.project_id && <Link to={`/projetos/${channel.project_id}`} className="btn sm" style={{ marginLeft: 'auto' }}>Abrir projeto</Link>}
      </div>
      <div className="chat-messages" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {!messages ? <Loading /> : (
          <>
            {hasOlder && messages.length > 0 && <div style={{ textAlign: 'center' }}><button type="button" className="btn sm" onClick={loadOlder}>Carregar mensagens antigas</button></div>}
            {!messages.length && <Empty>Nenhuma mensagem ainda. Comece a conversa!</Empty>}
            {messages.map((m) => {
              const day = isoDate(new Date(m.created_at)); // dia no fuso de quem está vendo
              const divider = day !== lastDay;
              lastDay = day;
              return (
                <Fragment key={m.id}>
                  {divider && <div className="day-divider">{day === today() ? 'Hoje' : brDate(day)}</div>}
                  <div className="msg">
                    <Avatar name={m.author_name} color={m.author_color} size={34} />
                    <div className="msg-body">
                      <div className="msg-meta">
                        <b>{m.author_name}</b>
                        <span className="small muted">{brTime(m.created_at)}{m.edited_at && !m.deleted ? ' · editada' : ''}</span>
                        {m.author_id === member?.id && !m.deleted && (
                          <span className="msg-actions" style={{ marginLeft: 'auto' }}>
                            <button type="button" className="btn ghost sm icon" onClick={() => edit(m)} title="Editar"><Icon name="edit" size={14} /></button>
                            <button type="button" className="btn ghost sm icon danger" onClick={() => remove(m)} title="Apagar"><Icon name="trash" size={14} /></button>
                          </span>
                        )}
                      </div>
                      {m.deleted ? <div className="msg-text muted"><i>Mensagem apagada</i></div> : <MessageText text={m.body} members={members.length ? members : activeMembers} me={member} />}
                      {m.attachments?.length > 0 && (
                        <div className="msg-files">
                          {m.attachments.map((a) => (/^image\//.test(a.mime_type || '')
                            ? <a key={a.id} href={fileUrl(a.id, true)} target="_blank" rel="noreferrer"><img src={fileUrl(a.id, true)} alt={a.file_name} loading="lazy" /></a>
                            : <a key={a.id} className="file-chip" href={fileUrl(a.id)}><Icon name="file" size={14} /><span className="truncate">{a.file_name}</span><span className="muted">{fileSize(a.size_bytes)}</span></a>))}
                        </div>
                      )}
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </>
        )}
      </div>
      <Composer channelId={channel.id} onSent={(msg) => { setMessages((m) => [...(m ?? []), msg]); stick.current = true; scrollEnd(); }} />
    </div>
  );
}

export default function Chat() {
  const { channelId } = useParams();
  const navigate = useNavigate();
  const { member } = useApp();
  const [channels, setChannels] = useState(null);
  const loadChannels = useCallback(() => api.get('/chat/channels').then(setChannels).catch(() => {}), []);
  useEffect(() => { loadChannels(); }, [loadChannels, member?.id]);
  useInterval(loadChannels, 30000);

  // No computador, abre o canal geral se nenhum foi escolhido
  useEffect(() => {
    if (!channelId && channels?.length && window.innerWidth > 760) navigate(`/chat/${channels[0].id}`, { replace: true });
  }, [channelId, channels, navigate]);

  if (!channels) return <Loading />;
  const active = channels.find((c) => String(c.id) === String(channelId));
  return (
    <div className={`card chat ${active ? 'has-room' : ''}`}>
      <ChannelList channels={channels} activeId={active?.id} />
      {active ? <Room key={active.id} channel={active} onRead={loadChannels} /> : <div className="chat-room"><Empty>Escolha um canal.</Empty></div>}
    </div>
  );
}
