-- =====================================================================
-- 003 — Prospecção: empresas que a WasBee contatou e o status de cada uma
-- Aplicada sozinha pelo sistema. Pode rodar mais de uma vez (IF NOT EXISTS).
-- =====================================================================
CREATE TABLE IF NOT EXISTS prospects (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company       TEXT NOT NULL,                       -- nome da empresa
  contact_name  TEXT,                                -- pessoa com quem falamos
  phone         TEXT,
  email         TEXT,
  instagram     TEXT,                                -- @ do Instagram ou site
  service_id    BIGINT REFERENCES services(id) ON DELETE SET NULL,   -- serviço oferecido
  channel       TEXT,                                -- WhatsApp, Instagram, e-mail, ligação...
  contacted_on  DATE NOT NULL DEFAULT CURRENT_DATE,
  contacted_by  BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'accepted', 'declined')),
  notes         TEXT,
  client_id     BIGINT REFERENCES clients(id) ON DELETE SET NULL,     -- preenchido ao virar cliente
  created_by    BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prospects_status ON prospects (status, contacted_on DESC);

DROP TRIGGER IF EXISTS trg_prospects_updated_at ON prospects;
CREATE TRIGGER trg_prospects_updated_at BEFORE UPDATE ON prospects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Fecha a API pública do Supabase para esta tabela (o sistema não usa essa API)
ALTER TABLE prospects ENABLE ROW LEVEL SECURITY;
