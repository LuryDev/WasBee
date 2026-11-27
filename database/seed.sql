-- =====================================================================
-- WasBee — Dados iniciais (rodar UMA vez, depois do schema.sql)
--
-- Tudo aqui é ponto de partida: nomes, etapas e textos podem ser
-- editados pelo próprio sistema depois.
-- Os serviços nascem SEM responsável, porque ainda não há membros
-- cadastrados; o sistema pede para definir o responsável no primeiro uso.
-- =====================================================================

-- ---- Serviços padrão -------------------------------------------------
INSERT INTO services (name, slug, description, color, position) VALUES
  ('Sistema básico',   'sistema-basico',   'Sistemas simples: cadastros, painéis e controles internos.', '#2563EB', 1),
  ('Landing page',     'landing-page',     'Páginas de captação e divulgação.',                          '#0EA5E9', 2),
  ('Sistema complexo', 'sistema-complexo', 'Sistemas com várias regras, perfis e integrações.',          '#1D4ED8', 3),
  ('Aplicativo',       'aplicativo',       'Aplicativos para celular.',                                  '#38BDF8', 4),
  ('Manutenção',       'manutencao',       'Ajustes, correções e suporte contínuo.',                     '#64748B', 5);

-- ---- Etapas padrão de cada serviço (checklist inicial) ---------------
INSERT INTO service_checklist_templates (service_id, title, position)
SELECT s.id, e.title, e.position
FROM (VALUES
  ('landing-page', 'Briefing e conteúdo',            1),
  ('landing-page', 'Layout / design',                2),
  ('landing-page', 'Desenvolvimento',                3),
  ('landing-page', 'Revisão com o cliente',          4),
  ('landing-page', 'Publicação e domínio',           5),
  ('landing-page', 'Entrega',                        6),

  ('sistema-basico', 'Levantamento de requisitos',   1),
  ('sistema-basico', 'Modelagem do banco de dados',  2),
  ('sistema-basico', 'Desenvolvimento',              3),
  ('sistema-basico', 'Testes',                       4),
  ('sistema-basico', 'Revisão com o cliente',        5),
  ('sistema-basico', 'Publicação',                   6),
  ('sistema-basico', 'Entrega',                      7),

  ('sistema-complexo', 'Levantamento e escopo',      1),
  ('sistema-complexo', 'Arquitetura e banco de dados', 2),
  ('sistema-complexo', 'Protótipo / telas',          3),
  ('sistema-complexo', 'Desenvolvimento por etapas', 4),
  ('sistema-complexo', 'Testes',                     5),
  ('sistema-complexo', 'Homologação com o cliente',  6),
  ('sistema-complexo', 'Publicação',                 7),
  ('sistema-complexo', 'Treinamento e entrega',      8),

  ('aplicativo', 'Escopo e telas',                   1),
  ('aplicativo', 'Design',                           2),
  ('aplicativo', 'Desenvolvimento',                  3),
  ('aplicativo', 'Testes em dispositivos',           4),
  ('aplicativo', 'Publicação na loja',               5),
  ('aplicativo', 'Entrega',                          6),

  ('manutencao', 'Diagnóstico do pedido',            1),
  ('manutencao', 'Ajuste / correção',                2),
  ('manutencao', 'Teste',                            3),
  ('manutencao', 'Aviso ao cliente',                 4)
) AS e(service_slug, title, position)
JOIN services s ON s.slug = e.service_slug;

-- ---- Canais do chat: um geral + um por serviço ------------------------
INSERT INTO chat_channels (name, kind) VALUES ('Geral', 'general');

INSERT INTO chat_channels (name, kind, service_id)
SELECT name, 'service', id FROM services;

-- ---- Modelos básicos de orçamento e contrato --------------------------
-- Variáveis entre {{ }} são trocadas pelos dados do projeto.
-- ATENÇÃO: o contrato abaixo é só um esqueleto. Peça para um(a) advogado(a)
-- revisar antes de usar com clientes.
INSERT INTO document_templates (kind, name, body) VALUES
('quote', 'Orçamento padrão',
'ORÇAMENTO — {{company.name}}

Cliente: {{client.name}} {{client.company}}
Serviço: {{service.name}}
Projeto: {{project.title}}

Valor: {{project.value}}
Prazo estimado de entrega: {{project.deadline}}
Forma de pagamento: {{project.payment_method}}

Este orçamento é válido por 15 dias.'),

('contract', 'Contrato de prestação de serviços (esqueleto)',
'CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATADA: {{company.name}}
CONTRATANTE: {{client.name}} {{client.company}} — CPF/CNPJ: {{client.tax_id}}

1. OBJETO: {{service.name}} — {{project.title}}.
2. PRAZO: entrega prevista até {{project.deadline}}.
3. VALOR E PAGAMENTO: {{project.value}}, via {{project.payment_method}}.
4. [Demais cláusulas: revisões, propriedade do código, confidencialidade, rescisão...]

Data: {{today}}');
