-- =====================================================================
-- WasBee — Sistema interno de gestão
-- Modelo de dados • PostgreSQL 14+
--
-- Convenções:
--   * Nomes de tabelas/colunas em inglês (snake_case); textos da interface em português.
--   * Dinheiro: NUMERIC(12,2) em reais. Nunca FLOAT.
--   * Datas/horas de registro: TIMESTAMPTZ. Prazos e vencimentos: DATE.
--   * "Status" e "tipos" usam TEXT + CHECK (mais fácil de alterar que ENUM do Postgres).
--   * Nada de apagar membros: usa-se active = FALSE, para o histórico continuar íntegro.
--   * A autoria (created_by / audit_log) vem do seletor "Quem está usando".
--     Quando o login existir, o mesmo campo passa a vir do usuário autenticado.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;  -- busca global tolerante a erros de digitação
                                         -- (se o provedor não permitir, comente esta linha
                                         --  e os índices "_trgm" no final do arquivo)

-- Mantém updated_at sempre atualizado (ligado por gatilho nas tabelas abaixo)
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Formas de pagamento aceitas (um DOMAIN evita repetir a lista em várias tabelas)
CREATE DOMAIN payment_method_type AS TEXT
  CHECK (VALUE IN ('pix','boleto','credit_card','debit_card','bank_transfer','cash','other'));


-- =====================================================================
-- 1. EQUIPE
-- =====================================================================
CREATE TABLE team_members (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          TEXT NOT NULL,
  job_title     TEXT NOT NULL,                 -- cargo
  avatar_color  TEXT,                          -- cor do avatar (iniciais) na interface
  active        BOOLEAN NOT NULL DEFAULT TRUE, -- inativo some do seletor, mas mantém histórico

  -- ---- Login (ver também database/migrations/002_login.sql) ----
  email         TEXT UNIQUE,
  username      TEXT,                          -- usuário de login (ex.: manuela.britto)
  password_hash TEXT,                          -- senha protegida com scrypt (nunca a senha em si)
  access_role   TEXT NOT NULL DEFAULT 'member'
                CHECK (access_role IN ('admin','member','viewer')),
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until  TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  -- ----------------------------------------------------------------

  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 2. SERVIÇOS (= "áreas" da empresa; cada um tem sua página e um responsável)
--    Novos serviços (Design, Banco de dados...) são só novas linhas aqui.
-- =====================================================================
CREATE TABLE services (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL UNIQUE,            -- usado na URL: /servicos/landing-page
  description TEXT,
  owner_id    BIGINT REFERENCES team_members(id) ON DELETE SET NULL, -- responsável
  color       TEXT,                            -- cor de destaque nos gráficos/etiquetas
  icon        TEXT,                            -- nome de ícone (opcional)
  position    INT NOT NULL DEFAULT 0,          -- ordem no menu
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Modelo de etapas do serviço. Ao criar um projeto, estas etapas são
-- copiadas para o checklist do projeto (que pode ser editado livremente).
CREATE TABLE service_checklist_templates (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id BIGINT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  position   INT NOT NULL DEFAULT 0
);


-- =====================================================================
-- 3. CLIENTES
-- =====================================================================
CREATE TABLE clients (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       TEXT NOT NULL,                    -- pessoa de contato ou nome do cliente
  company    TEXT,
  email      TEXT,
  phone      TEXT,
  tax_id     TEXT,                             -- CPF/CNPJ (útil para contratos)
  origin     TEXT,                             -- de onde veio: Instagram, indicação, WhatsApp...
  notes      TEXT,
  created_by BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 4. PROJETOS / PEDIDOS
-- =====================================================================
CREATE TABLE projects (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title             TEXT NOT NULL,             -- nome do pedido (ex.: "Site da Padaria Central")

  -- Cliente: não dá para apagar cliente que tem projetos (RESTRICT)
  client_id         BIGINT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,

  service_id        BIGINT NOT NULL REFERENCES services(id) ON DELETE RESTRICT, -- serviço solicitado
  executing_area_id BIGINT REFERENCES services(id) ON DELETE SET NULL,          -- área que vai executar
  closed_by_id      BIGINT REFERENCES team_members(id) ON DELETE SET NULL,      -- quem fechou a venda

  status            TEXT NOT NULL DEFAULT 'quote'
                    CHECK (status IN ('quote','approved','in_progress','in_review','delivered','paused')),
                    -- quote=Orçamento, approved=Aprovado, in_progress=Em andamento,
                    -- in_review=Em revisão, delivered=Entregue, paused=Pausado
  board_position    NUMERIC NOT NULL DEFAULT 0, -- ordem do cartão dentro da coluna do kanban

  start_date        DATE,
  deadline          DATE,                       -- prazo de entrega
  delivered_on      DATE,                       -- preenchido quando vai para "Entregue"

  value             NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  payment_method    payment_method_type,
  payment_status    TEXT NOT NULL DEFAULT 'pending'
                    CHECK (payment_status IN ('pending','partial','paid')),
                    -- A API recalcula este campo a partir das movimentações
                    -- (transactions) ligadas ao projeto.

  notes             TEXT,
  created_by        BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Checklist de etapas de cada projeto
CREATE TABLE project_checklist_items (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  position   INT NOT NULL DEFAULT 0,
  due_date   DATE,                              -- prazo da etapa (opcional)
  done       BOOLEAN NOT NULL DEFAULT FALSE,
  done_at    TIMESTAMPTZ,
  done_by_id BIGINT REFERENCES team_members(id) ON DELETE SET NULL
);


-- =====================================================================
-- 5. COBRANÇAS RECORRENTES (mensalidades de manutenção)
--    Um job diário gera uma movimentação "pendente" por mês para cada
--    cobrança ativa, sem duplicar (ver índice único em transactions).
-- =====================================================================
CREATE TABLE recurring_charges (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id      BIGINT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  project_id     BIGINT REFERENCES projects(id) ON DELETE SET NULL,
  service_id     BIGINT REFERENCES services(id) ON DELETE SET NULL,
  description    TEXT NOT NULL,                 -- ex.: "Manutenção mensal — Padaria Central"
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method payment_method_type,
  day_of_month   INT NOT NULL CHECK (day_of_month BETWEEN 1 AND 28), -- até 28 evita problema com fevereiro
  start_date     DATE NOT NULL,
  end_date       DATE,                          -- vazio = sem data para terminar
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_by     BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 6. FINANCEIRO
--    kind: income (entrada) | investment (investimento) | expense (despesa)
--    Parcelas = várias linhas para o mesmo projeto.
--    Saldo = entradas pagas − (investimentos + despesas pagos).
-- =====================================================================
CREATE TABLE transactions (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind                 TEXT NOT NULL CHECK (kind IN ('income','investment','expense')),
  description          TEXT NOT NULL,
  amount               NUMERIC(12,2) NOT NULL CHECK (amount > 0), -- sempre positivo; o "kind" dá o sinal
  category             TEXT,                    -- ex.: hospedagem, ferramentas, marketing

  -- Vínculos opcionais (para os filtros por serviço e cliente).
  -- Se project_id for informado, a API preenche service_id/client_id a partir do projeto.
  project_id           BIGINT REFERENCES projects(id) ON DELETE SET NULL, -- mantém o dinheiro se o projeto sumir
  service_id           BIGINT REFERENCES services(id) ON DELETE SET NULL,
  client_id            BIGINT REFERENCES clients(id) ON DELETE SET NULL,
  recurring_charge_id  BIGINT REFERENCES recurring_charges(id) ON DELETE SET NULL,

  payment_method       payment_method_type,
  status               TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending','paid')),
  due_date             DATE NOT NULL DEFAULT CURRENT_DATE, -- vencimento / data prevista
  paid_on              DATE,                                -- data em que realmente entrou/saiu
  CONSTRAINT chk_paid_has_date CHECK (status <> 'paid' OR paid_on IS NOT NULL),

  created_by           BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Garante que a mensalidade de um mês só seja gerada uma vez
CREATE UNIQUE INDEX uq_transactions_recurring_month
  ON transactions (recurring_charge_id, due_date)
  WHERE recurring_charge_id IS NOT NULL;


-- =====================================================================
-- 7. CHAT DA EQUIPE
--    Canais: 1 geral + 1 por serviço + 1 por projeto (criados pela API).
-- =====================================================================
CREATE TABLE chat_channels (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('general','service','project')),
  service_id BIGINT UNIQUE REFERENCES services(id) ON DELETE CASCADE,
  project_id BIGINT UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_channel_target CHECK (
    (kind = 'general' AND service_id IS NULL     AND project_id IS NULL) OR
    (kind = 'service' AND service_id IS NOT NULL AND project_id IS NULL) OR
    (kind = 'project' AND project_id IS NOT NULL AND service_id IS NULL)
  )
);

-- Só pode existir um canal geral
CREATE UNIQUE INDEX uq_one_general_channel ON chat_channels (kind) WHERE kind = 'general';

CREATE TABLE chat_messages (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel_id BIGINT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  author_id  BIGINT NOT NULL REFERENCES team_members(id) ON DELETE RESTRICT,
  body       TEXT NOT NULL DEFAULT '',          -- pode ser vazio se a mensagem só tiver anexo
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at  TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ                        -- "apagar" mensagem = marcar, não remover
);

-- Quem foi mencionado com @ em cada mensagem (gera notificação)
CREATE TABLE message_mentions (
  message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  member_id  BIGINT NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, member_id)
);

-- Até onde cada pessoa leu cada canal (contador de não lidas)
CREATE TABLE channel_reads (
  channel_id   BIGINT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  member_id    BIGINT NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, member_id)
);


-- =====================================================================
-- 8. ANEXOS
--    Os arquivos ficam no disco/armazenamento (storage_key); aqui só os metadados.
--    Cada anexo pertence a EXATAMENTE UM destino: projeto, cliente, mensagem ou
--    movimentação financeira (comprovante).
-- =====================================================================
CREATE TABLE attachments (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file_name      TEXT NOT NULL,                 -- nome original
  mime_type      TEXT,
  size_bytes     BIGINT,
  storage_key    TEXT NOT NULL UNIQUE,          -- caminho/chave do arquivo no armazenamento
  uploaded_by_id BIGINT REFERENCES team_members(id) ON DELETE SET NULL,

  project_id     BIGINT REFERENCES projects(id)      ON DELETE CASCADE,
  client_id      BIGINT REFERENCES clients(id)       ON DELETE CASCADE,
  message_id     BIGINT REFERENCES chat_messages(id) ON DELETE CASCADE,
  transaction_id BIGINT REFERENCES transactions(id)  ON DELETE CASCADE,
  CONSTRAINT chk_attachment_single_target
    CHECK (num_nonnulls(project_id, client_id, message_id, transaction_id) = 1),

  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 9. MODELOS DE ORÇAMENTO E CONTRATO
--    O corpo do modelo usa variáveis como {{client.name}}, {{project.value}},
--    {{project.deadline}}, {{service.name}}. A API troca as variáveis e salva
--    o texto final em project_documents (uma "foto" do que foi enviado).
-- =====================================================================
CREATE TABLE document_templates (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('quote','contract')),
  name       TEXT NOT NULL,
  service_id BIGINT REFERENCES services(id) ON DELETE SET NULL, -- vazio = vale para todos os serviços
  body       TEXT NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_documents (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id  BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  template_id BIGINT REFERENCES document_templates(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('quote','contract')),
  title       TEXT NOT NULL,
  content     TEXT NOT NULL,                    -- texto já preenchido
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','signed')),
  created_by  BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 10. NOTIFICAÇÕES
--    Geradas pela API/jobs: menções, prazos chegando/vencidos, pagamentos pendentes.
--    dedupe_key impede avisar a mesma coisa duas vezes
--    (ex.: 'deadline_soon:project:12:2026-12-05').
-- =====================================================================
CREATE TABLE notifications (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipient_id BIGINT NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN
                 ('mention','deadline_soon','deadline_overdue',
                  'payment_pending','payment_overdue','recurring_generated','system')),
  title        TEXT NOT NULL,
  body         TEXT,
  entity_type  TEXT,                            -- 'project', 'transaction', 'chat_message'...
  entity_id    BIGINT,                          -- para abrir o item ao clicar
  dedupe_key   TEXT,
  read_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (recipient_id, dedupe_key)
);


-- =====================================================================
-- 11. HISTÓRICO DE ALTERAÇÕES (auditoria)
--    Gravado pela API (e não por gatilhos do banco), porque é a API que sabe
--    quem está agindo. member_name é uma cópia do nome na hora da ação.
--    changes guarda só o que mudou: {"status": {"from":"approved","to":"in_progress"}}
-- =====================================================================
CREATE TABLE audit_log (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   BIGINT REFERENCES team_members(id) ON DELETE SET NULL,
  member_name TEXT,
  action      TEXT NOT NULL CHECK (action IN ('create','update','delete')),
  entity_type TEXT NOT NULL,                    -- 'project', 'client', 'transaction', 'service'...
  entity_id   BIGINT,
  summary     TEXT,                             -- frase legível: "Moveu 'Site X' para Em revisão"
  changes     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =====================================================================
-- 12. ÍNDICES (filtros, dashboard, kanban, calendário e busca)
-- =====================================================================
CREATE INDEX idx_projects_status_board ON projects (status, board_position);
CREATE INDEX idx_projects_deadline     ON projects (deadline);
CREATE INDEX idx_projects_client       ON projects (client_id);
CREATE INDEX idx_projects_service      ON projects (service_id);
CREATE INDEX idx_projects_area         ON projects (executing_area_id);

CREATE INDEX idx_checklist_project     ON project_checklist_items (project_id, position);
CREATE INDEX idx_checklist_templates   ON service_checklist_templates (service_id, position);

CREATE INDEX idx_tx_kind_status        ON transactions (kind, status);
CREATE INDEX idx_tx_due_date           ON transactions (due_date);
CREATE INDEX idx_tx_paid_on            ON transactions (paid_on);
CREATE INDEX idx_tx_service            ON transactions (service_id);
CREATE INDEX idx_tx_client             ON transactions (client_id);
CREATE INDEX idx_tx_project            ON transactions (project_id);

CREATE INDEX idx_messages_channel_time ON chat_messages (channel_id, created_at DESC);
CREATE INDEX idx_mentions_member       ON message_mentions (member_id);

CREATE INDEX idx_notifications_inbox   ON notifications (recipient_id, read_at, created_at DESC);

CREATE INDEX idx_audit_entity          ON audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_time            ON audit_log (created_at DESC);

-- Busca global (clientes, projetos, mensagens)
CREATE INDEX idx_clients_name_trgm     ON clients  USING gin (name  gin_trgm_ops);
CREATE INDEX idx_clients_company_trgm  ON clients  USING gin (company gin_trgm_ops);
CREATE INDEX idx_projects_title_trgm   ON projects USING gin (title gin_trgm_ops);
CREATE INDEX idx_messages_body_trgm    ON chat_messages USING gin (body gin_trgm_ops);


-- =====================================================================
-- 13. GATILHOS de updated_at
-- =====================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['team_members','services','clients','projects',
                           'recurring_charges','transactions','document_templates']
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%1$s_updated_at BEFORE UPDATE ON %1$I
         FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;


-- =====================================================================
-- 14. VIEWS que alimentam o dashboard e o calendário
-- =====================================================================

-- Receita (entradas já pagas) por serviço e por mês → gráfico do dashboard
CREATE VIEW v_revenue_by_service_month AS
SELECT date_trunc('month', paid_on)::date AS month,
       service_id,
       SUM(amount)                        AS total
FROM transactions
WHERE kind = 'income' AND status = 'paid'
GROUP BY 1, 2;

-- Totais gerais: entradas, investimentos, despesas e saldo (só o que já foi pago)
CREATE VIEW v_balance AS
SELECT
  COALESCE(SUM(amount) FILTER (WHERE kind = 'income'),     0) AS income,
  COALESCE(SUM(amount) FILTER (WHERE kind = 'investment'), 0) AS investment,
  COALESCE(SUM(amount) FILTER (WHERE kind = 'expense'),    0) AS expense,
  COALESCE(SUM(amount) FILTER (WHERE kind = 'income'),     0)
    - COALESCE(SUM(amount) FILTER (WHERE kind IN ('investment','expense')), 0) AS balance
FROM transactions
WHERE status = 'paid';

-- Calendário: prazos de projetos + vencimentos de pagamentos/recebimentos pendentes
CREATE VIEW v_calendar_events AS
SELECT 'project_deadline'::text AS event_type,
       p.id                     AS entity_id,
       p.deadline               AS event_date,
       p.title                  AS label,
       p.service_id             AS service_id
FROM projects p
WHERE p.deadline IS NOT NULL
UNION ALL
SELECT CASE WHEN t.kind = 'income' THEN 'payment_receivable' ELSE 'payment_payable' END,
       t.id,
       t.due_date,
       t.description,
       t.service_id
FROM transactions t
WHERE t.status = 'pending';
