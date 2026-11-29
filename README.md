# WasBee — sistema interno de gestão

Sistema só para a equipe, com login individual: dashboard financeiro, projetos/pedidos, kanban, calendário, clientes, financeiro (com mensalidades), chat com anexos e @menções, histórico de alterações, busca global, notificações e modelos de orçamento/contrato.

**Tecnologia:** React (Vite) + Node.js (Express) + PostgreSQL.
**Hospedagem (planos gratuitos):** Vercel (site + API) e Supabase (banco + arquivos).

```
Navegador ──► Vercel ──► site React (arquivos estáticos)
         │          └──► /api/...  → função Node (Express)  ──► Supabase Postgres
         └─────────────► anexos: enviados e baixados DIRETO do Supabase Storage (links assinados)
```

---

## 1. Estrutura

```
wasbee/
├── api/index.js            # entrada da API na Vercel (reaproveita o Express de server/)
├── vercel.json             # build, rotas, cron diário
├── database/
│   ├── schema.sql          # tabelas, índices e views
│   ├── seed.sql            # serviços padrão, etapas, canais e modelos
│   ├── supabase-rls.sql    # segurança do Supabase (rodar uma vez)
│   └── migrations/         # atualizações do banco (aplicadas pelo npm run db:setup)
├── server/                 # API (Node + Express)
│   ├── scripts/setup-db.js     # cria/atualiza o banco e a pasta de anexos
│   ├── scripts/setup-logins.js # cria o administrador e os acessos da equipe
│   └── src/
│       ├── config/         # .env, conexão com o banco, armazenamento de arquivos
│       ├── middleware/     # login (sessão), permissões, erros
│       ├── modules/        # uma pasta por assunto (projects, finance, chat...)
│       ├── jobs/           # mensalidades e avisos automáticos
│       └── utils/
├── client/                 # site (React)
│   └── src/
│       ├── styles/theme.css  # ← CORES DA MARCA (troque aqui)
│       ├── components/
│       └── pages/
└── .env.example            # modelo das configurações
```

---

## 2. Preparar o Supabase (uma vez)

Você já criou as tabelas. Falta:

1. **Segurança:** no **SQL Editor**, rode o conteúdo de `database/supabase-rls.sql`. O Supabase publica as tabelas numa API automática; esse script fecha essa porta. O WasBee não usa essa API, então nada muda no sistema.
2. **Conexão do banco:** clique em **Connect** (topo do projeto) e copie a string do **Transaction pooler** (porta **6543**). Troque `[YOUR-PASSWORD]` pela senha do banco. Esse é o `DATABASE_URL`.
3. **Chaves para os anexos:** em **Project Settings → API Keys**, copie:
   - a **URL do projeto** (ex.: `https://abcdefgh.supabase.co`) → `SUPABASE_URL`;
   - a **chave secreta** (`sb_secret_...`; em projetos antigos, a chave `service_role`) → `SUPABASE_SECRET_KEY`.

> ⚠️ A chave secreta dá acesso total ao projeto. Ela só fica no `.env` e nas variáveis da Vercel; o código nunca a envia ao navegador.

---

## 3. Colocar no GitHub

Descompacte o `wasbee.zip` **na raiz do repositório** e envie para o GitHub. Sem terminal: use o **GitHub Desktop** (Commit → Push) ou, no site do GitHub, **Add file → Upload files** arrastando as pastas. Pelo terminal:

```bash
git add .
git commit -m "WasBee: sistema interno"
git push
```

O `.env` não vai para o GitHub (está no `.gitignore`).

---

## 4. Rodar no seu computador

Precisa de **Node.js 22** (`node -v` para conferir).

```bash
npm install
cp .env.example .env          # no Windows: copy .env.example .env
```

Preencha no `.env`: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (passo 2). Depois:

```bash
npm run db:setup      # confere o banco e cria a pasta privada "wasbee-anexos" no Supabase Storage
npm run dev:server    # terminal 1 → API em http://localhost:3001
npm run dev:client    # terminal 2 → site em http://localhost:5173
```

Abra **http://localhost:5173**.

> Rodar no computador é **opcional**: dá para usar só a versão publicada na Vercel. As atualizações do banco e a pasta de anexos são feitas sozinhas pelo sistema.

---

## 5. Criar os acessos (tudo pelo navegador)

Não precisa rodar comando nenhum: o sistema aplica sozinho as atualizações do banco e cria a pasta dos anexos.

**1. Seu acesso de administrador (uma vez só)**
1. Na Vercel, em **Settings → Environment Variables**, crie `SETUP_CODE` com um código só seu (ex.: `minha-chave-wasbee-123`). Depois vá em **Deployments → ⋯ → Redeploy**.
2. Abra o endereço do sistema. Como ainda não existe administrador, aparece a tela **Primeiro acesso**.
3. Preencha seu nome, usuário (ex.: `luiz.santos`), senha e o **código** do passo 1. Pronto: você entra como **administrador**.

Depois que existe um administrador, essa tela some e o código não serve para mais nada.

**2. A equipe**
Em **Equipe → Adicionar membro**, preencha nome, cargo e, se quiser, a **Senha inicial** (pode ser a mesma para todos, ex.: `WasBee2026`). Vazio = o sistema gera uma. Ao salvar, aparece uma mensagem pronta para mandar no WhatsApp. No primeiro login cada pessoa cria a própria senha.

Outros botões da tela Equipe (só administradores):
- **Nova senha**: para quem esqueceu. A senha antiga para de funcionar e a pessoa sai de todos os navegadores.
- **Desativar**: corta o acesso na hora, mantendo o histórico.
- **Perfil**: *Administrador* (tudo, inclusive gerenciar acessos), *Membro* (vê e edita tudo, menos a equipe) ou *Somente leitura*.

**Segurança incluída:** senhas guardadas com scrypt (nunca a senha em si), sessão em cookie protegido (`HttpOnly`), bloqueio de 15 min após 5 senhas erradas, proteção contra CSRF, e o sistema nunca fica sem um administrador ativo.

> Alternativa pelo terminal (opcional): `npm run users:setup -- --senha=WasBee2026 "Nome 1" "Nome 2"`.

---

## 6. Publicar na Vercel

1. Entre em **vercel.com** com sua conta do GitHub → **Add New… → Project** → escolha o repositório.
2. Não precisa mexer em Build/Output: o `vercel.json` já define tudo.
3. Abra **Environment Variables** e adicione:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | string do **Transaction pooler** (porta 6543) |
| `DATABASE_SSL` | `true` |
| `SUPABASE_URL` | URL do projeto Supabase |
| `SUPABASE_SECRET_KEY` | chave secreta do Supabase |
| `CRON_SECRET` | um texto longo e aleatório (protege a rotina diária) |
| `SETUP_CODE` | um código só seu, para criar o primeiro administrador (seção 5) |
| `COMPANY_NAME` | `WasBee` |

4. Clique em **Deploy**. O endereço fica algo como `wasbee.vercel.app`.

Cada `git push` publica uma nova versão sozinho.

O login fica salvo no navegador por 30 dias (renova sozinho para quem usa sempre). A antiga variável `TEAM_PASSWORD` não é mais usada: pode apagar da Vercel.

**Rotina diária:** o `vercel.json` agenda `/api/jobs/run` uma vez por dia (por volta das 7h, horário de Brasília). Ela gera as mensalidades e os avisos de prazo/pagamento. Essas rotinas também rodam quando alguém abre o sistema, então ninguém precisa fazer nada.

---

## 7. Limites dos planos gratuitos (importante)

Tudo aqui roda sem pagar nada, mas os planos gratuitos têm regras:

**Vercel (Hobby)**
- A Vercel diz que o plano Hobby é para **uso pessoal e não comercial**. Um sistema interno de empresa pode ser entendido como uso comercial. Leia as regras de uso justo da Vercel e decida; o plano que cobre uso comercial é o Pro (pago).
- **Cron:** no plano gratuito, só uma execução por dia e sem horário exato dentro da hora marcada.
- **Tamanho:** cada chamada à API aceita no máximo 4,5 MB. Por isso os anexos vão direto para o Supabase e não passam pela Vercel.
- **Chamadas por mês:** existe um limite mensal. O sistema foi ajustado para economizar: o chat atualiza a cada 6 s só com a tela do chat aberta, e nada atualiza com a aba em segundo plano. Para uma equipe pequena, sobra.

**Supabase (Free)**
- **Pausa por inatividade:** projeto sem uso por 7 dias é pausado (é só reativar no painel). A rotina diária da Vercel consulta o banco todo dia, o que deve manter o projeto ativo.
- **Espaço:** 500 MB de banco, 1 GB de arquivos, 5 GB de tráfego por mês.
- **Sem backup automático** no plano gratuito. Faça uma cópia de vez em quando: no seu computador, `pg_dump "SUA_DATABASE_URL" > backup.sql`.

---

## 8. Personalizar

- **Cores:** `client/src/styles/theme.css` (variáveis `--color-primary`, `--color-sidebar`...).
- **Logo:** hoje é o texto "WasBee" em `client/src/components/Layout.jsx` (procure `sidebar-brand`).
- **Status, formas de pagamento e rótulos:** `server/src/utils/constants.js` e `client/src/utils/format.js` (mantenha iguais).
- **Etapas padrão de cada serviço:** na própria tela do serviço, no fim da página.
- **Modelos de orçamento e contrato:** em **Modelos de documentos**. ⚠️ O contrato que vem pronto é um esqueleto; peça para um advogado revisar antes de usar com clientes.

---

## 9. Como as coisas funcionam

- **Autoria:** tudo que cada pessoa cria ou altera vai para o **Histórico** com o nome de quem estava logado.
- **Permissões:** as regras ficam em `server/src/middleware/guard.js` (função `canAccess`).
- **Pagamentos:** o status do projeto (pendente/parcial/pago) se atualiza pelas entradas lançadas nele. **Gerar parcelas** divide o valor.
- **Equipe online:** a barra lateral mostra quem está online agora, e a página Equipe mostra "Online agora" ou "visto por último há…". Conta como online quem está com o sistema aberto e na tela (até 2 minutos sem uso). As atualizações automáticas de fundo não contam.
- **Prospecção:** empresas contatadas com status *Esperando resposta*, *Serviço aceito* ou *Serviço recusado* (dá para mudar direto na lista). Com o serviço aceito, **Adicionar aos clientes** cria o cliente com os dados da prospecção (origem "Prospecção ativa"), sem duplicar se clicar de novo. Também dá para marcar se a amostra já foi feita (com o link da Vercel) e escolher alguém para **notificar** como possível responsável: a pessoa recebe um aviso no sino.
- **Mensalidades:** cada mensalidade ativa cria, todo mês, uma entrada **pendente** no dia do vencimento.
- **Avisos:** prazos (3 dias antes e quando atrasa), recebimentos, contas a pagar e menções. Vão para o responsável do serviço e quem fechou o projeto; se não houver nenhum, para a equipe toda.
- **Chat:** canal geral, um por serviço e um por projeto (criados sozinhos). `@nome` menciona; `@todos` avisa a equipe.
- **Anexos:** até 20 MB por arquivo (PDF, imagens, documentos Office, planilhas, .zip). Ficam numa pasta **privada** do Supabase; cada abertura gera um link que vale 5 minutos.
- **Exportar:** no Financeiro, CSV e PDF exportam exatamente o que está filtrado. O CSV abre direto no Excel em português.
- **Excluir:** projetos excluídos mantêm os pagamentos. Clientes com projetos não podem ser excluídos. Membros e serviços são desativados, nunca apagados.

## 10. Problemas comuns

| Sintoma | Solução |
|---|---|
| `Faltou DATABASE_URL` | Falta o `.env` (computador) ou a variável na Vercel. |
| `ENOTFOUND` / `ENETUNREACH` ao conectar | Você usou a "Direct connection". Use o **Transaction pooler** (porta 6543). |
| Erro de SSL | `DATABASE_SSL=true`. |
| "Não foi possível acessar o armazenamento de arquivos" | Confira `SUPABASE_URL` e `SUPABASE_SECRET_KEY` e rode `npm run db:setup` para criar a pasta `wasbee-anexos`. |
| Anexos em `server/uploads` em vez do Supabase | `SUPABASE_URL`/`SUPABASE_SECRET_KEY` estão vazias no `.env`. |
| Sistema fora do ar depois de dias sem uso | O Supabase pausou o projeto: reative no painel do Supabase. |
| "Usuário ou senha incorretos" | Confira o usuário (ex.: `manuela.britto`, tudo minúsculo). Esqueceu? Um administrador gera uma nova senha em **Equipe**. |
| "Muitas tentativas erradas" | A conta fica bloqueada 15 minutos após 5 erros. Espere ou peça uma nova senha ao administrador. |
| "Nenhum acesso criado ainda" na tela de login | Rode `npm run db:setup` e `npm run users:setup` no computador. |
| Erro `column "username" does not exist` | Faltou aplicar a atualização do banco: `npm run db:setup`. |
