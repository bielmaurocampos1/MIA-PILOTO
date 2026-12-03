# Publicação no Render — MIA Logo Studio V8.5

## Opção recomendada: Blueprint

1. Envie o conteúdo desta pasta para um repositório Git.
2. No Render, escolha **New + → Blueprint**.
3. Selecione o repositório que contém o arquivo `render.yaml`.
4. Preencha os valores solicitados:
   - `OPENAI_API_KEY`
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
5. Confirme a criação do serviço.

O Blueprint já configura:

- runtime Node;
- plano compatível com disco persistente;
- `npm ci && npm run check` como build;
- `npm start` como inicialização;
- health check em `/health`;
- `SESSION_SECRET` gerado automaticamente;
- armazenamento persistente em `/var/data/mia-logo-studio`.

## Atualização de um serviço já existente

Se o serviço não usa Blueprint, mantenha:

- **Build Command:** `npm ci && npm run check`
- **Start Command:** `npm start`
- **Health Check Path:** `/health`

Variáveis:

- `NODE_ENV=production`
- `OPENAI_API_KEY`
- `OPENAI_TEXT_MODEL=gpt-4o-mini`
- `OPENAI_IMAGE_MODEL=gpt-image-2`
- `SESSION_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `STORAGE_ROOT=/var/data/mia-logo-studio`

Adicione um disco persistente com:

- **Mount Path:** `/var/data`
- **Size:** 5 GB ou mais

Sem disco persistente, usuários, projetos, propostas, mockups, imagens finais e as pastas administrativas por cliente podem desaparecer após reinicializações e novos deploys.

Os sete modelos-base dos mockups já fazem parte do código. As prévias personalizadas geradas para cada cliente são salvas no disco persistente, dentro da pasta `mockups` do respectivo projeto.

A página **Gerações**, exclusiva do ADM, cria também o diretório `admin-generations` dentro de `STORAGE_ROOT`. Cada cliente recebe uma pasta, cada projeto recebe uma subpasta e os arquivos são classificados em propostas, logotipo aprovado, mockups e finais.

## Verificação

Após o deploy, abra:

```text
https://SEU-SERVICO.onrender.com/health
```

A resposta deve indicar `ok: true` e `version: "8.5.0"`.
