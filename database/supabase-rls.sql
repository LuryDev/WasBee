-- =====================================================================
-- WasBee — Segurança no Supabase (rodar UMA vez no SQL Editor do Supabase)
--
-- O Supabase publica automaticamente as tabelas do schema "public" numa API
-- própria (Data API / PostgREST). Sem RLS ligado, quem tiver a chave pública
-- ("anon") do projeto consegue ler e alterar os dados por essa porta.
--
-- O WasBee NÃO usa essa API: o servidor Node conecta direto no banco como dono
-- das tabelas, e o dono ignora o RLS. Então ligar o RLS sem criar nenhuma
-- política fecha a porta do Supabase e não muda nada no sistema.
-- =====================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Conferência: todas as linhas devem mostrar rowsecurity = true
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
