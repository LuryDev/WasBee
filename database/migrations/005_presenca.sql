-- =====================================================================
-- 005 — Presença: último acesso de verdade e quem está online
-- Antes, o "último acesso" só mudava quando a pessoa digitava a senha.
-- Como o login dura 30 dias e se renova sozinho, quase ninguém tinha
-- o último acesso atualizado. Agora cada uso do sistema conta.
-- =====================================================================
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

-- Ponto de partida: o mais recente entre o último login e o último uso de sessão conhecido
UPDATE team_members m SET last_seen_at = GREATEST(m.last_login_at, s.ultima)
FROM (SELECT member_id, MAX(created_at) AS ultima FROM sessions GROUP BY member_id) s
WHERE s.member_id = m.id AND m.last_seen_at IS NULL;
UPDATE team_members SET last_seen_at = last_login_at WHERE last_seen_at IS NULL AND last_login_at IS NOT NULL;
