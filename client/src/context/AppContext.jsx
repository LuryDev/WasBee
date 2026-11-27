// Estado global: senha da equipe, membros, "quem está usando", serviços e avisos rápidos (toasts).
// >>> Quando houver login: "member" passa a ser o usuário autenticado; o resto do app não muda.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setApiMember } from '../api/client';
import { CHART_COLORS, OTHER_COLOR } from '../utils/format';

const AppContext = createContext(null);
const STORAGE_KEY = 'wasbee.memberId';

const readStored = () => {
  try { return Number(localStorage.getItem(STORAGE_KEY)) || null; } catch { return null; }
};

export function AppProvider({ children }) {
  const [gate, setGate] = useState({ checked: false, enabled: false, ok: true });
  const [members, setMembers] = useState(null);
  const [services, setServices] = useState([]);
  const [memberId, setMemberIdState] = useState(readStored);
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, type = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 5000 : 2800);
  }, []);
  const toastError = useCallback((e) => toast(e?.message || String(e), 'error'), [toast]);

  const loadMembers = useCallback(async () => setMembers(await api.get('/members?all=1')), []);
  const loadServices = useCallback(async () => setServices(await api.get('/services?all=1')), []);

  const boot = useCallback(async () => {
    try {
      const g = await api.get('/gate/status');
      setGate({ checked: true, ...g });
      if (g.enabled && !g.ok) return;
      await Promise.all([loadMembers(), loadServices()]);
    } catch (e) {
      setGate((g) => ({ ...g, checked: true }));
      toastError(e);
    }
  }, [loadMembers, loadServices, toastError]);

  useEffect(() => { boot(); }, [boot]);
  useEffect(() => {
    const onGate = () => setGate((g) => ({ ...g, enabled: true, ok: false }));
    window.addEventListener('wasbee:gate', onGate);
    return () => window.removeEventListener('wasbee:gate', onGate);
  }, []);

  const activeMembers = useMemo(() => (members ?? []).filter((m) => m.active), [members]);
  const member = activeMembers.find((m) => m.id === memberId) ?? null;
  setApiMember(member?.id ?? null);

  const setMember = useCallback((id) => {
    try { localStorage.setItem(STORAGE_KEY, String(id ?? '')); } catch { /* navegador sem armazenamento */ }
    setMemberIdState(id);
  }, []);

  // Cor fixa de cada serviço (pela ordem de cadastro). Do 9º em diante: cinza "Outros".
  const serviceColor = useCallback((serviceId) => {
    const ordered = [...services].sort((a, b) => a.id - b.id);
    const i = ordered.findIndex((s) => s.id === serviceId);
    return i >= 0 && i < CHART_COLORS.length ? CHART_COLORS[i] : OTHER_COLOR;
  }, [services]);

  const value = {
    gate, boot, members: members ?? [], membersLoaded: members !== null, activeMembers, member, setMember,
    loadMembers, services, activeServices: services.filter((s) => s.active), loadServices, serviceColor,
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
