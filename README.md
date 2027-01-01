# Avantfy — landing + plataforma completa

Identidade visual **Avantfy** (laranja) sobre a estrutura da landing pública de referência (`https://nexusfyplanosassinatura.lovable.app/`), acompanhada de uma plataforma funcional com backend, persistência em SQLite, autenticação, lojas públicas e painel administrativo.

Todo o código é próprio. Nenhum código proprietário, marca de terceiros ou ativo protegido foi copiado sem autorização; os arquivos em `public/assets/` são as imagens públicas usadas na página de referência para reproduzir fielmente o preview.

## Requisitos

- Node.js >= 22.13 (usa `node:sqlite` sem flag, disponível no binário local em `.runtime/bin`)
- npm

## Como executar

```bash
cd nexusfy
export PATH="$PWD/.runtime/bin:$PATH"

# Desenvolvimento (API em 3001 + Vite em 5173)
npm install
npm run dev

# Produção (build + API servindo frontend e /api em 3001)
npm run build
npm start
```

Aplicação: `http://127.0.0.1:3001`

Variáveis de ambiente: copie `.env.example` para `.env` e preencha conforme necessário. Sem `APP_SECRET`, uma chave efêmera é gerada por processo (sessões não sobrevivem a reinícios e tokens criptografados não podem ser recuperados após reinício).

## Banco de dados (Opção B aprovada: Postgres)

- **Produção/Vercel (recomendado):** defina `DATABASE_URL` (ou `POSTGRES_URL` / `POSTGRES_PRISMA_URL` / `POSTGRES_URL_NON_POOLING`) com a URL do Neon/Vercel Postgres. O schema é criado/atualizado automaticamente no boot (`initDb`) e os dados ficam persistentes.
- **Desenvolvimento local (fallback):** sem `DATABASE_URL`, o sistema usa SQLite local em `./data/nexusfy.db` (driver `node:sqlite`).
- **Fallback serverless sem DB:** em Vercel sem `DATABASE_URL`, cai para `/tmp` (efêmero) — não usar para dados reais.

Isso mantém isolamento por usuário (todas as consultas filtram por dono/role) tanto no SQLite quanto no Postgres.

## Estrutura

- `src/components/Landing.tsx` — landing pública, preservando layout, textos, tipografia, marquee, FAQ e links de checkout da referência, com a identidade visual Avantfy (marca e paleta laranja).
- `src/pages/` — telas autenticadas (`Dashboard`, `Products`, `Stores`, `Suppliers`, `Orders`, `Sales`, `Integrations`, `Plans`, `Notifications`, `Messages`, `Profile`, `Admin`) e vitrine pública `/l/:slug`.
- `server/index.ts`, `server/db.ts`, `server/security.ts`, `server/ai.ts`, `server/routes/` — API Express, esquema SQLite (17 tabelas), scrypt, sessões httpOnly, AES-256-GCM para tokens e rotas de negócio.
- `shared/constants.ts` — textos da landing, planos/checkouts, catálogo inicial e metadados dos provedores.
- `data/nexusfy.db` — banco SQLite criado automaticamente na primeira execução.

## Conta administradora

Defina `ADMIN_EMAIL` e `ADMIN_PASSWORD` antes do primeiro `npm start` para criar a conta com role `admin`. O acesso a `/app/admin` e `/api/admin/*` é restrito a essa role.

## Integrações oficiais (Mercado Livre e Shopee)

Os fluxos OAuth e os endpoints de sincronização usam as URLs oficiais documentadas por cada provedor, mas **não são ativados sem credenciais próprias e autorização do titular da conta**. Sem `ML_CLIENT_ID`/`ML_CLIENT_SECRET`/`ML_REDIRECT_URI` ou `SHOPEE_PARTNER_ID`/`SHOPEE_PARTNER_KEY`/`SHOPEE_REDIRECT_URI`, a interface informa explicitamente "configuração necessária" e as rotas de autorização respondem `503`, sem simular sucesso.

É possível salvar tags de afiliado independentemente para gerar links de compra formatados para cada marketplace; cliques são registrados no banco e refletidos no painel.

Documentação:
- Mercado Livre: https://developers.mercadolivre.com.br/devcenter/pt_BR/article/autorizacao-e-oauth
- Shopee: https://open.shopee.com/documents?module=87&type=1&id=496

## Pagamentos / assinaturas

Os botões da landing apontam para os checkouts Wiven originais (observados na referência). O acesso externo a esses URLs retorna HTTP 403 neste ambiente, portanto a confirmação automática via checkout não pôde ser testada. A ativação de plano é feita por webhook (`POST /api/webhooks/wiven`, com `WIVEN_WEBHOOK_SECRET` opcional) ou, apenas em desenvolvimento local, definindo `ALLOW_LOCAL_PAYMENT_CONFIRM=true` e confirmando a referência gerada em `/api/subscription/select`.

## Logo e banner

Por padrão, o gerador usa um renderizador SVG local determinístico (sem custo e sem dependência externa), sanitizando a saída. Para usar um provedor de IA externo compatível com Chat Completions, configure `AI_API_URL`, `AI_API_KEY` e opcionalmente `AI_MODEL`.
