# Contexto para continuidade (handoff) — Avantfy

Este pacote contém **somente código-fonte e recursos estáticos**. Não inclui `node_modules`, `.runtime`, `dist` nem `data/nexusfy.db` (gerado em runtime).

## Identidade atual
- Marca **Avantfy** (`≡Avantfy`), paleta laranja (`--color-brand: oklch(80% .175 55)` ≈ `#ff9b3a`, `--color-brand-soft: oklch(96% .04 55)`, `--color-brand-ink: oklch(32% .09 40)`).
- Layout, textos, tipografia, marquee, FAQ e links de checkout da landing de referência preservados; apenas marca e cores foram adaptadas.

## Objetivo original
- Réplica da landing `https://nexusfyplanosassinatura.lovable.app/?utm_source=chatgpt.com` + plataforma completa (auth, dashboard, catálogo/produto, lojas + vitrine pública, fornecedores, pedidos, vendas, integrações ML/Shopee, planos, notificações, mensagens, perfil, admin).
- Regras do usuário: não inventar dados como se fossem reais; não afirmar integração funcionando sem testar; se algo exigir acesso autorizado, informar antes de inventar solução; código próprio, sem copiar ativos/código proprietário sem autorização; manter isolamento de dados entre usuários.

## Estado verificado
- `npm ci`, `npm run typecheck` e `npm run build` passam (Node >= 22.13, usa `node:sqlite` sem flag; binário local em `.runtime/bin` no ambiente original).
- Não existe script `test` no `package.json`; as 42 verificações de API foram executadas por script externo.
- Segurança: scrypt, sessões httpOnly, AES-256-GCM, roles user/admin, zod, limitador de login, sanitização de SVG e validação de URLs http(s)/locais.

## Bloqueios externos (mantidos honestos, NÃO simular)
1. **Mercado Livre / Shopee OAuth e sincronização real**: exigem credenciais próprias do parceiro (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_REDIRECT_URI`, `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY`, `SHOPEE_REDIRECT_URI`) e autorização da conta. Sem elas, `/api/integrations/:provider/authorize` retorna 503 e a UI mostra "configuração necessária". Tags de afiliado funcionam independentemente para gerar links.
2. **Checkout Wiven**: links oficiais na landing retornam HTTP 403 externamente; confirmação via `POST /api/webhooks/wiven` (com `WIVEN_WEBHOOK_SECRET` opcional) ou `ALLOW_LOCAL_PAYMENT_CONFIRM=true` em dev.
3. **Persistência em Vercel**: `node:sqlite` grava em disco local efêmero; para produção serverless é necessário banco externo persistente configurado pelo titular.

## Como rodar
```bash
npm ci
npm run dev      # API 3001 + Vite 5173
# ou
npm run build && npm start   # tudo em 127.0.0.1:3001
```
Copiar `.env.example` para `.env`. Conta admin criada no bootstrap definindo `ADMIN_EMAIL` e `ADMIN_PASSWORD` antes do primeiro start.

## Atualização (Opção B - banco persistente)
- Banco: suporta **Postgres/Neon** (persistente) quando `DATABASE_URL`/`POSTGRES_URL`/`POSTGRES_PRISMA_URL`/`POSTGRES_URL_NON_POOLING` está definida; fallback SQLite local (`node:sqlite`, `data/nexusfy.db`) quando ausente. Schema criado em `initDb()`.
- Camada de acesso: `server/db.ts` expõe API async (`prepare().run/get/all`, `exec`) e converte placeholders/`datetime('now')`/`INSERT OR IGNORE` para Postgres.
- Rotas/segurança/lib migradas para `await` (async) mantendo isolamento por `user_id`/role.
- Teste de isolamento: `tests/isolation.test.mjs` (node:test) + script `npm test`.
- Observação: em Vercel sem `DATABASE_URL` o fallback `/tmp` é efêmero; produção deve usar Postgres (opção B).
