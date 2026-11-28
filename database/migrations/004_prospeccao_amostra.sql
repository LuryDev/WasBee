-- =====================================================================
-- 004 — Prospecção: amostra (site de demonstração) e responsável notificado
-- Aplicada sozinha pelo sistema. Pode rodar mais de uma vez (IF NOT EXISTS).
-- =====================================================================
-- "A amostra já foi desenvolvida?" e o link da Vercel
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS sample_done BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS sample_url TEXT;
-- Possível responsável pelo serviço (recebe uma notificação no sino)
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS responsible_id BIGINT REFERENCES team_members(id) ON DELETE SET NULL;
