# MIA Logo Studio V8.2 Cloud

Versão preparada para Railway e VPS, preservando a interface e as funções da V8.1.

## Railway

Variáveis obrigatórias:

- `OPENAI_API_KEY`
- `SESSION_SECRET`
- `NODE_ENV=production`

Variáveis opcionais:

- `OPENAI_TEXT_MODEL=gpt-4o-mini`
- `OPENAI_IMAGE_MODEL=gpt-image-1`
- `STORAGE_ROOT=/data/mia-storage` (quando houver volume persistente)

O Railway fornece `PORT` automaticamente. Não crie uma variável `PORT` manualmente.

## Persistência

Sem um volume, os projetos e usuários podem ser apagados quando o serviço for reconstruído. Para testes rápidos isso é aceitável. Para manter dados, conecte um volume e defina `STORAGE_ROOT` para o caminho montado.

## Local

Execute `npm install` e `npm start`. Localmente, o programa continua procurando uma porta livre a partir da porta 3000.
