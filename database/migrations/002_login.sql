-- =====================================================================
-- 002 — Login individual
-- Rodada automaticamente por "npm run db:setup" (ou "npm run users:setup").
-- Pode rodar mais de uma vez sem problema (IF NOT EXISTS).
-- =====================================================================

-- Usuário de login (ex.: manuela.britto), sempre em minúsculas
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_team_members_username ON team_members (lower(username));

-- Senha temporária: obriga a pessoa a criar a própria senha no primeiro acesso
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

-- Proteção contra tentativas de adivinhar a senha (bloqueia 15 min após 5 erros)
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS failed_logins INT NOT NULL DEFAULT 0;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Quem for cadastrado daqui em diante entra como "membro" (não administrador)
ALTER TABLE team_members ALTER COLUMN access_role SET DEFAULT 'member';

-- Sessões abertas (uma por navegador). Guardamos só o "hash" do código do cookie,
-- então nem quem lê o banco consegue usar a sessão de outra pessoa.
CREATE TABLE IF NOT EXISTS sessions (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash   TEXT NOT NULL UNIQUE,
  member_id    BIGINT NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions (member_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);

-- Mesma proteção das outras tabelas no Supabase (a API automática dele não enxerga os dados)
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
