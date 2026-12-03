# MIA Logo Studio V8.7.5

Dashboard da MultixPrint para conduzir briefing, receber referências, gerar propostas de logotipo com a OpenAI, solicitar alterações e aprovar a versão final.

## O que mudou na V8.5

- corrigido o carregamento infinito da imagem na tela de proposta;
- carregamento da proposta agora é imediato, idempotente e possui recuperação por timeout;
- proteção do cliente limitada ao download casual das imagens, sem bloquear navegação ou carregamento;
- SVGs do ChatGPT fornecidos pelo cliente integrados à tela de acesso, navegação e geração;
- interface da Dashboard e do login modernizada, mantendo o fluxo da V8.4;
- aprovação do cliente instantânea, sem aguardar geração de alta resolução;
- animação imediata com a proposta aprovada e continuidade rápida do processo;
- a confirmação de aprovação destaca o botão principal **PRÉVIA DE MATERIAL**, com a explicação **VER COMO FICARIA SEU MATERIAL IMPRESSO**, levando diretamente à página de Mockups;
- finalização em alta resolução, JPG/PDF e downloads restritos ao ADM no painel e no servidor;
- nova página **Mockups** liberada somente depois da aprovação do logotipo;
- sete modelos de materiais baseados nas imagens fornecidas: cartão de visita, carteiras de vacinação, receituários, ficha de atendimento e planejamento semanal;
- geração de uma única prévia JPEG de até 1024 × 1024 px, com qualidade econômica, compressão e histórico salvo no projeto;
- a IA recebe primeiro o molde técnico e depois o logotipo aprovado, preservando produto, cenário, perspectiva, dimensões, tabelas, linhas, campos e textos funcionais;
- somente a camada de identidade visual é adaptada: paleta nos elementos já existentes, logotipo, dados da marca e detalhes decorativos dentro das áreas reservadas;
- elementos temáticos pertencentes à marca de exemplo podem ser substituídos somente dentro da mesma área decorativa, sem invadir tabelas ou áreas de escrita;
- o logotipo aprovado é aplicado como assinatura principal e como marca-d’água sutil exclusivamente no plano de fundo do material, atrás do conteúdo;
- imagens de referência enviadas no briefing agora seguem dentro da própria chamada de geração, junto com o prompt, em vez de serem usadas apenas como resumo textual;
- cada proposta registra quantas referências visuais foram efetivamente vinculadas à geração;
- nova página administrativa **Gerações**, visível somente para o ADM, com clientes e projetos separados em pastas;
- o acervo do ADM reúne logotipo aprovado, histórico de propostas, todos os mockups e arquivos finais, com busca e download por cliente ou projeto;
- cada geração também é registrada automaticamente em `admin-generations`, com subpastas próprias e manifesto por projeto, sem remover os arquivos originais;
- os mockups são apenas visualizações de venda; arquivos finais de impressão continuam sob responsabilidade do ADM;
- configuração `render.yaml` incluída com health check, variáveis e disco persistente;
- versão atualizada para `8.5.0` em toda a aplicação.

## O que mudou na V8.6

- o fluxo correto do gerador individual da V8.5 foi preservado, com instruções mais rígidas para proteger o molde técnico;
- o kit completo agora usa uma única geração e entrega uma única imagem com cinco materiais;
- linha do tempo visível para cliente e ADM;
- solicitação de orçamento diretamente a partir de cada mockup;
- página **Gerações** ampliada com filtros, favoritos, notas, status comercial, arquivamento e downloads administrativos;
- aprovação do cliente continua instantânea;
- arquivos de alta resolução e downloads continuam exclusivos do ADM.

Consulte `ALTERACOES_V8_6.md` para os detalhes.

## Atualização V8.6.3

Ao clicar em **Quero produzir este material**, o cliente agora abre uma página comercial própria com:

- botão **ATENDIMENTO HUMANIZADO**, direcionando ao WhatsApp configurado da MultixPrint;
- botão **COMPRAR DIRETO NO SITE**, direcionando ao site oficial;
- aviso em destaque para informar: **“Meu logotipo foi criado e aprovado no MIA.”**;
- opção secundária para adiantar quantidade, acabamento e observações ao ADM.

Na geração de prévias:

- o botão **GERAR KIT EM 1 IMAGEM** inicia imediatamente, sem janela de confirmação;
- propostas, mockups e finalização exibem um aviso permanente de que a IA pode cometer erros;
- o cliente é orientado a conferir o resultado e gerar novamente ou solicitar uma alteração quando necessário.

Na V8.6.3, o mockup passa a tratar cada imagem-base como **molde técnico bloqueado**:

- dimensões, páginas, tabelas, linhas, colunas, campos, títulos técnicos, textos funcionais, margens e posições não podem ser redesenhados;
- a IA altera somente cores nos elementos gráficos existentes, logotipo, dados comerciais e detalhes decorativos já reservados;
- a marca-d’água é aplicada somente no plano de fundo do material, atrás do conteúdo e sem alterar tabelas, campos ou textos;
- o mesmo comportamento vale para o mockup individual e para a imagem única do kit com cinco materiais.

## Catálogo por profissão — V8.7

- nova seleção com 18 profissões, seguindo a organização fornecida;
- na V8.7.1, nenhuma imagem aparece antes da seleção da profissão;
- o seletor passou a fazer parte fixa do HTML da página de Mockups, evitando que uma interface antiga permaneça visível quando o JavaScript é atualizado;
- coleção **Veterinário** com 19 materiais oficiais;
- as outras profissões já aparecem preparadas e identificadas como **em breve**;
- os sete modelos anteriores deixam de aparecer no catálogo e são substituídos pelas novas bases;
- cada material continua usando uma única imagem-base como molde técnico bloqueado;
- tabelas, campos, textos técnicos, dimensões e perspectiva permanecem inalterados;
- cores de faixas, cabeçalhos, bordas, linhas e preenchimentos das tabelas passam a acompanhar a paleta do logotipo aprovado;
- marca-d’água continua restrita ao fundo do material;
- o kit veterinário usa uma única imagem-base já composta com cinco materiais, evitando a montagem temporária de cinco referências;
- o kit continua gerando somente uma imagem final e consumindo no máximo uma chamada da API.

Consulte `ALTERACOES_V8_7.md` para a relação completa dos materiais.

## Responsividade — V8.7.2

- menu hambúrguer corrigido em celulares e tablets;
- barra lateral acessível com fechamento pelo botão, fundo, item escolhido ou tecla Esc;
- rolagem do conteúdo bloqueada somente enquanto o menu móvel está aberto;
- dashboard, projetos, propostas, mockups, Gerações, produção, formulários e modais adaptados para telas de 320 px até monitores;
- cabeçalho e botões reorganizados automaticamente em celulares compactos;
- campos mantêm tamanho adequado ao toque e evitam zoom automático no iPhone;
- tela de acesso adaptada para celulares e dispositivos com pouca altura.

## Catálogo e kits selecionáveis — V8.7.5

- 96 modelos organizados por profissão, sem misturar arquivos entre categorias;
- 1 material selecionado permite somente o mockup individual;
- 2 ou mais materiais selecionados permitem somente o kit;
- o kit reúne exatamente os modelos escolhidos em uma única imagem e uma única chamada de geração;
- avisos orientam o cliente quando a seleção não corresponde ao botão usado;
- login e cadastro centralizados em celulares.

## Experiência móvel — V8.7.3

- conversa com a MIA disponível em todas as páginas do celular por um botão flutuante brilhante;
- a janela abre e fecha sem perder o projeto ou o histórico já salvo;
- geração do mockup ganhou uma animação leve de materiais sendo personalizados;
- mensagens da geração de logotipo agora continuam alternando em ciclo até a conclusão;
- Veterinário aparece antes das outras profissões no catálogo;
- materiais de mockup permanecem em duas colunas até nos celulares mais compactos.

## Uso local

1. Instale o Node.js 20 ou 22.
2. Copie `.env.example` para `.env`.
3. Preencha `OPENAI_API_KEY`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`.
4. Execute:

```bash
npm ci
npm start
```

O endereço local será informado no terminal.

## Validação

```bash
npm test
```

## Render

Consulte `README_RENDER_V8_7.md`. O `render.yaml` já define o serviço web, o comando de build, o health check e o armazenamento persistente.

Importante: o sistema salva usuários, projetos, propostas, mockups, arquivos aprovados e o acervo administrativo em pastas dentro do diretório indicado por `STORAGE_ROOT`. No Render, mantenha o disco persistente configurado para não perder esses arquivos após reinicializações ou novos deploys.
