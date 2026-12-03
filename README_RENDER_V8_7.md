# Publicação no Render — MIA Logo Studio V8.7.5

Esta atualização adiciona o catálogo por profissão, 19 bases veterinárias e uma base única para o kit de cinco materiais. Os avisos de conferência e o bloqueio de dimensões, tabelas, campos e textos técnicos continuam ativos.

## Blueprint recomendado

1. Extraia o ZIP e envie o conteúdo para um repositório Git.
2. No Render, escolha **New + → Blueprint**.
3. Selecione o repositório que contém `render.yaml`.
4. Preencha `OPENAI_API_KEY`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`.
5. Informe `BUSINESS_WHATSAPP` somente com DDI, DDD e número para ativar o botão **ATENDIMENTO HUMANIZADO**.
6. Confirme a criação do serviço.

O Blueprint configura Node.js, `npm ci && npm run check`, `npm start`, health check em `/health`, segredo de sessão e disco persistente em `/var/data`.

## Serviço existente

Use:

```text
Build Command: npm ci && npm run check
Start Command: npm start
Health Check Path: /health
```

Variáveis:

```text
NODE_ENV=production
OPENAI_API_KEY=...
OPENAI_TEXT_MODEL=gpt-4o-mini
OPENAI_IMAGE_MODEL=gpt-image-2
BUSINESS_WHATSAPP=5511999999999
SESSION_SECRET=...
ADMIN_EMAIL=...
ADMIN_PASSWORD=...
STORAGE_ROOT=/var/data/mia-logo-studio
```

## Disco persistente

Mantenha um disco de pelo menos 5 GB montado em `/var/data`. Ele guarda usuários, projetos, referências, propostas, mockups, solicitações comerciais, configurações do acervo e arquivos finais.

## Verificação

Após o deploy, abra:

```text
https://SEU-SERVICO.onrender.com/health
```

A resposta deve informar a versão `8.7.5`. Para validar antes de publicar:

```bash
npm ci
npm run check
npm run test:smoke
```
