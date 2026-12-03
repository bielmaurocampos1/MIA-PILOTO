# Atualização no Render — MIA V8.4

1. Faça backup do projeto atual.
2. Substitua os arquivos do repositório pelos arquivos desta versão.
3. Não envie o arquivo `.env` para o GitHub.
4. No Render, mantenha as variáveis existentes e confirme:
   - `OPENAI_API_KEY`
   - `OPENAI_IMAGE_MODEL=gpt-image-2`
   - `OPENAI_TEXT_MODEL` (mantenha o valor atual)
5. Faça commit e push. O Render iniciará o deploy automaticamente.

Esta versão não inclui `node_modules`, `.git`, `.env` nem dados de usuários/projetos do servidor.
