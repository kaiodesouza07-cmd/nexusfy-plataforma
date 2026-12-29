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
