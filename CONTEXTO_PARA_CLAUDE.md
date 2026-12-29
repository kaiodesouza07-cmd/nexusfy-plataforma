# Contexto para continuidade (handoff)

Este pacote contém **somente código-fonte e recursos estáticos** de `nexusfy/`. Não inclui `node_modules`, `.runtime`, `dist` nem `data/nexusfy.db` (gerado em runtime).

## Objetivo original
- Réplica pixel-fiel da landing `https://nexusfyplanosassinatura.lovable.app/?utm_source=chatgpt.com` + plataforma completa (auth, dashboard, catálogo/produto, lojas + vitrine pública, fornecedores, pedidos, vendas, integrações ML/Shopee, planos, notificações, mensagens, perfil, admin).
- Regras do usuário: não inventar dados como se fossem reais; não afirmar integração funcionando sem testar; se algo exigir acesso autorizado, informar antes de inventar solução; código próprio, sem copiar ativos/código proprietário sem autorização.

## Estado verificado
- `npm run typecheck` e `npm run build` passam (Node >= 22.5, usa `node:sqlite`; binário local em `.runtime/bin` no ambiente original).
- Landing: 280/280 nós DOM idênticos à referência a 1000px (exceto "Entrar" → "Painel" quando logado); mesma altura 4368px e tokens computados; sem erros de console.
- 42/42 verificações de API ponta a ponta passaram (auth, CRUD, lojas/publicação/cliques, dashboard, fornecedores, pedidos→vendas, CSV, tags, scripts, notificações, limites de plano, perfil/senha, webhook, admin).
- 13 telas autenticadas + mobile 375px: 0 erros no console, sem overflow horizontal; imagens e links internos OK.
- Segurança: scrypt, sessões httpOnly, AES-256-GCM, roles user/admin, zod, limitador de login, sanitização de SVG e validação de URLs http(s)/locais.

## Bloqueios externos (mantidos honestos, NÃO simular)
1. **Mercado Livre / Shopee OAuth e sincronização real**: exigem credenciais próprias do parceiro (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_REDIRECT_URI`, `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY`, `SHOPEE_REDIRECT_URI`) e autorização da conta. Sem elas, `/api/integrations/:provider/authorize` retorna 503 e a UI mostra "configuração necessária". Tags de afiliado funcionam independentemente para gerar links.
2. **Checkout Wiven**: links oficiais na landing retornam HTTP 403 externamente; confirmação via `POST /api/webhooks/wiven` (com `WIVEN_WEBHOOK_SECRET` opcional) ou `ALLOW_LOCAL_PAYMENT_CONFIRM=true` em dev.

## Como rodar
```bash
npm install
npm run dev      # API 3001 + Vite 5173
# ou
npm run build && npm start   # tudo em 127.0.0.1:3001
```
Copiar `.env.example` para `.env`. Conta admin criada no bootstrap definindo `ADMIN_EMAIL` e `ADMIN_PASSWORD` antes do primeiro start.
