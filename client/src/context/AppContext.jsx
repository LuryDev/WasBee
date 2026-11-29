// Estado global: quem está logado, equipe, serviços e avisos rápidos (toasts).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { CHART_COLORS, OTHER_COLOR } from '../utils/format';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  // auth.me = pessoa logada (null = tela de login); configured = já existe algum acesso criado
  const [auth, setAuth] = useState({ checked: false, me: null, configured: true });
  const [members, setMembers] = useState(null);
  const [services, setServices] = useState([]);
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, type = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 5000 : 2800);
  }, []);
  const toastError = useCallback((e) => toast(e?.message || String(e), 'error'), [toast]);

  const loadMembers = useCallback(async () => setMembers(await api.get('/members?all=1')), []);
  const loadServices = useCallback(async () => setServices(await api.get('/services?all=1')), []);

  const loadData = useCallback(async (me) => {
    if (!me || me.must_change_password) return; // com senha temporária, nada além de trocar a senha
    await Promise.all([loadMembers(), loadServices()]).catch(toastError);
  }, [loadMembers, loadServices, toastError]);

  const boot = useCallback(async () => {
    const me = await api.get('/auth/me').catch(() => null);
    if (me) {
      setAuth({ checked: true, me, configured: true });
      await loadData(me);
    } else {
      const st = await api.get('/auth/status').catch(() => ({ configured: true }));
      setAuth({ checked: true, me: null, configured: st.configured, setupCodeSet: st.setup_code_set });
    }
  }, [loadData]);
  useEffect(() => { boot(); }, [boot]);

  const login = useCallback(async (username, password) => {
    const me = await api.post('/auth/login', { username, password });
    setAuth({ checked: true, me, configured: true });
    await loadData(me);
  }, [loadData]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setAuth((a) => ({ ...a, me: null }));
    setMembers(null);
  }, []);

  // Primeiro administrador, criado pela tela de login
  const setupFirstAdmin = useCallback(async (body) => {
    const me = await api.post('/auth/setup', body);
    setAuth({ checked: true, me, configured: true });
    await loadData(me);
  }, [loadData]);

  // Depois de trocar a senha (ou editar o próprio cadastro)
  const refreshMe = useCallback(async () => {
    const me = await api.get('/auth/me');
    if (!me) { setAuth((a) => ({ ...a, me: null })); return; }
    setAuth((a) => ({ ...a, me }));
    await loadData(me);
  }, [loadData]);

  // Sessão expirou em alguma chamada → volta para o login
  useEffect(() => {
    const onLogout = () => { setAuth((a) => ({ ...a, me: null })); setMembers(null); };
    window.addEventListener('wasbee:logout', onLogout);
    return () => window.removeEventListener('wasbee:logout', onLogout);
  }, []);

  // Presença: quem está online e há quanto tempo cada um usou o sistema.
  // Só pergunta com a aba visível: quem está com o sistema aberto e olhando aparece como online.
  const [presence, setPresence] = useState({});
  const loadPresence = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const list = await api.get('/members/presenca');
      setPresence(Object.fromEntries(list.map((p) => [p.id, p])));
    } catch { /* silencioso */ }
  }, []);
  useEffect(() => {
    if (!auth.me) return undefined;
    loadPresence();
    const t = setInterval(loadPresence, 60000);
    document.addEventListener('visibilitychange', loadPresence);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', loadPresence); };
  }, [auth.me?.id, loadPresence]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeMembers = useMemo(() => (members ?? []).filter((m) => m.active), [members]);

  // Cor fixa de cada serviço (pela ordem de cadastro). Do 9º em diante: cinza "Outros".
  const serviceColor = useCallback((serviceId) => {
    const ordered = [...services].sort((a, b) => a.id - b.id);
    const i = ordered.findIndex((s) => s.id === serviceId);
    return i >= 0 && i < CHART_COLORS.length ? CHART_COLORS[i] : OTHER_COLOR;
  }, [services]);

  const member = auth.me;
  const value = {
    auth, login, logout, refreshMe, setupFirstAdmin,
    member, isAdmin: member?.access_role === 'admin', canEdit: !!member && member.access_role !== 'viewer',
    members: members ?? [], membersLoaded: members !== null, activeMembers, loadMembers, presence, loadPresence,
    services, activeServices: services.filter((s) => s.active), loadServices, serviceColor,
    toast, toastError,
  };
  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.type === 'error' ? 'error' : ''}`}>{t.message}</div>)}
      </div>
    </AppContext.Provider>
  );
}

export const useApp = () => useContext(AppContext);
