// Carrega dados de uma rota da API e oferece reload(). url = null não carrega nada.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

export function useFetch(url) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!!url);
  const latest = useRef(url);

  const reload = useCallback(async () => {
    if (!url) return;
    latest.current = url;
    setLoading(true);
    try {
      const d = await api.get(url);
      if (latest.current === url) { setData(d); setError(null); }
    } catch (e) {
      if (latest.current === url) setError(e.message);
    } finally {
      if (latest.current === url) setLoading(false);
    }
  }, [url]);

  useEffect(() => { reload(); }, [reload]);
  return { data, setData, error, loading, reload };
}

// Executa algo de tempos em tempos. Pausa quando a aba está escondida e atualiza na hora ao voltar,
// assim ninguém gasta chamadas à toa com o sistema aberto em segundo plano.
export function useInterval(fn, ms) {
  const saved = useRef(fn);
  useEffect(() => { saved.current = fn; }, [fn]);
  useEffect(() => {
    if (!ms) return undefined;
    const id = setInterval(() => { if (!document.hidden) saved.current(); }, ms);
    const onVisible = () => { if (!document.hidden) saved.current(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [ms]);
}
