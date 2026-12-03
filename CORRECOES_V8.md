# MIA Logo Studio V8

## Correção principal

A edição de imagens não envia mais `fs.createReadStream()` sem tipo MIME. Toda proposta ou referência passa por validação com Sharp, é normalizada para PNG e convertida com `toFile(..., { type: "image/png" })` antes de seguir para a OpenAI.

## Mantido

- Interface clássica
- Responsividade
- Login e cadastro
- Perfis cliente e administrador
- Briefing, referências e fontes
- Chat da MIA
- Geração, revisão, histórico e aprovação
- Materiais impressos
- Porta automática

## Proteções

- Rejeição local de arquivos corrompidos
- Aceita PNG, JPG e WEBP
- Normalização automática para PNG
- Exclusão do temporário após cada chamada
- Validação da imagem retornada pela API
- Mensagens claras de erro
