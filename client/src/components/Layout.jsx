// Estrutura da tela: menu lateral, barra do topo (busca, notificações, menu da pessoa logada) e conteúdo.
import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useInterval } from '../hooks/useFetch';
import { brDateTime } from '../utils/format';
import Icon from './Icon';
import { Avatar, useClickOutside } from './ui';
import { ChangePasswordModal } from './Onboarding';

const MAIN_NAV = [
  ['/', 'dashboard', 'Dashboard'],
  ['/projetos', 'folder', 'Projetos'],
  ['/kanban', 'columns', 'Kanban'],
  ['/calendario', 'calendar', 'Calendário'],
  ['/clientes', 'users', 'Clientes'],
  ['/prospeccao', 'target', 'Prospecção'],
  ['/financeiro', 'wallet', 'Financeiro'],
  ['/chat', 'chat', 'Chat'],
];
const ADMIN_NAV = [
  ['/servicos', 'layers', 'Gerenciar serviços'],
  ['/equipe', 'team', 'Equipe'],
  ['/modelos', 'file', 'Modelos de documentos'],
  ['/historico', 'history', 'Histórico'],
];

function Notifications() {
  const { member } = useApp();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  useClickOutside(ref, useCallback(() => setOpen(false), []));

  // Guarda de quem é a lista: se a pessoa trocar no meio do carregamento, a resposta antiga é ignorada
  const owner = useRef(member?.id);
  owner.current = member?.id;
  const load = useCallback(async () => {
    const asked = owner.current;
    try {
      const d = await api.get('/notifications', { fundo: true });
      if (owner.current === asked) setData(d);
    } catch { /* silencioso */ }
  }, []);
  const location = useLocation();
  useEffect(() => { setData({ items: [], unread: 0 }); load(); }, [load, member?.id]);
  useEffect(() => { load(); }, [load, location.pathname]); // confere ao trocar de página
  useInterval(load, 60000); // e a cada 1 min

  // Abre o item ligado ao aviso
  const openItem = async (n) => {
    setOpen(false);
    if (!n.read_at) api.post(`/notifications/${n.id}/read`).then(load).catch(() => {});
    if (n.entity_type === 'project') navigate(`/projetos/${n.entity_id}`);
    else if (n.entity_type === 'chat_channel') navigate(`/chat/${n.entity_id}`);
    else if (n.entity_type === 'transaction') navigate('/financeiro?status=pending');
    else if (n.entity_type === 'prospect') navigate(`/prospeccao?abrir=${n.entity_id}`);
  };
  const readAll = async () => { await api.post('/notifications/read-all'); load(); };

  return (
    <div className="dropdown" ref={ref}>
      <button type="button" className="btn ghost icon" style={{ position: 'relative' }} onClick={() => setOpen((o) => !o)} aria-label="Notificações">
        <Icon name="bell" />
        {data.unread > 0 && <span className="badge-count bell-count">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="dropdown-panel">
          <div className="card-head">
            <h3>Notificações</h3>
            {data.unread > 0 && <button type="button" className="btn sm ghost actions" onClick={readAll}>Marcar todas como lidas</button>}
          </div>
          <div className="scroll">
            {!data.items.length && <div className="empty">Nada por aqui.</div>}
            {data.items.map((n) => (
              <div key={n.id} className={`notif ${n.read_at ? '' : 'unread'}`} role="button" tabIndex={0}
                onClick={() => openItem(n)} onKeyDown={(e) => e.key === 'Enter' && openItem(n)}>
                <div style={{ fontWeight: 600 }}>{n.title}</div>
                {n.body && <div className="small muted">{n.body}</div>}
                <div className="small muted">{brDateTime(n.created_at)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const ROLE_LABEL = { admin: 'Administrador', member: 'Membro', viewer: 'Somente leitura' };

// Menu da pessoa logada: trocar senha e sair
function UserMenu() {
  const { member, logout } = useApp();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, useCallback(() => setOpen(false), []));
  return (
    <div className="dropdown" ref={ref}>
      <button type="button" className="btn ghost user-btn" onClick={() => setOpen((o) => !o)} aria-label="Menu da conta" aria-expanded={open}>
        <Avatar name={member.name} color={member.avatar_color} size={30} />
        <span className="hide-mobile truncate" style={{ maxWidth: 140 }}>{member.name.split(' ')[0]}</span>
      </button>
      {open && (
        <div className="dropdown-panel user-panel">
          <div className="card-body">
            <b>{member.name}</b>
            <div className="small muted">{member.job_title} · {ROLE_LABEL[member.access_role]}</div>
            <div className="small muted">usuário: {member.username}</div>
          </div>
          <button type="button" className="menu-item" onClick={() => { setOpen(false); setChanging(true); }}>Trocar senha</button>
          <button type="button" className="menu-item danger-text" onClick={logout}>Sair</button>
        </div>
      )}
      {changing && <ChangePasswordModal onClose={() => setChanging(false)} />}
    </div>
  );
}

export default function Layout() {
  const { activeServices, serviceColor, member, activeMembers, presence } = useApp();
  const online = activeMembers.filter((m) => presence[m.id]?.online);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  const loadUnread = useCallback(async () => {
    try {
      const chans = await api.get('/chat/channels', { fundo: true });
      setChatUnread(chans.reduce((s, c) => s + Number(c.unread || 0), 0));
    } catch { /* silencioso */ }
  }, []);
  useEffect(() => { loadUnread(); }, [loadUnread, member?.id, location.pathname]);
  useInterval(loadUnread, 60000);

  const submitSearch = (e) => {
    e.preventDefault();
    if (search.trim().length >= 2) navigate(`/busca?q=${encodeURIComponent(search.trim())}`);
  };

  const link = ([to, icon, label]) => (
    <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
      <Icon name={icon} /> {label}
      {to === '/chat' && chatUnread > 0 && <span className="badge-count">{chatUnread}</span>}
    </NavLink>
  );

  return (
    <div className="app">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand"><img className="abelha" src="/marca/abelha.png" alt="" /><img className="nome" src="/marca/wasbee-claro.png" alt="WasBee" /></div>
        <nav>
          {MAIN_NAV.map(link)}
          <div className="nav-section">Serviços</div>
          {activeServices.map((s) => (
            <NavLink key={s.id} to={`/servicos/${s.slug}`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <i className="nav-dot" style={{ background: serviceColor(s.id) }} /> {s.name}
            </NavLink>
          ))}
          <div className="nav-section">Administração</div>
          {ADMIN_NAV.map(link)}
          <div className="nav-section">Online agora</div>
          <div className="online-list" aria-live="polite">
            {online.length ? online.map((m) => (
              <div key={m.id} className="online-item"><Avatar name={m.name} color={m.avatar_color} size={22} online />
                <span className="truncate">{m.name.split(' ')[0]}{m.id === member?.id ? ' (você)' : ''}</span></div>
            )) : <div className="online-item muted">Ninguém no momento</div>}
          </div>
        </nav>
      </aside>
      <div className={`backdrop ${menuOpen ? 'show' : ''}`} onClick={() => setMenuOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button type="button" className="btn ghost icon menu-btn" onClick={() => setMenuOpen(true)} aria-label="Abrir menu"><Icon name="menu" /></button>
          <form className="topbar-search" onSubmit={submitSearch} role="search">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Buscar projetos, clientes, mensagens..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Busca global" />
          </form>
          <div className="topbar-right">
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
