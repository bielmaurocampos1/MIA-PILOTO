# Alterações da V8.5

## Tela de proposta

O carregamento infinito podia ocorrer porque a proteção do cliente aplicava `loading="lazy"` a todas as imagens. A proposta era solicitada enquanto a tela do Studio ainda estava oculta, e alguns navegadores não iniciavam o download da imagem. A mesma imagem também podia ser reiniciada várias vezes durante uma única atualização da interface.

A V8.5:

- força carregamento prioritário apenas para a proposta principal;
- reutiliza a imagem já carregada quando a geração não mudou;
- identifica cada tentativa para impedir que respostas antigas sobrescrevam a atual;
- encerra a espera após 20 segundos e exibe o botão **Tentar novamente**;
- evita chamadas duplicadas após a conclusão da geração.

## Proteção de imagens

A proteção do cliente agora atua somente contra download casual:

- bloqueio de menu de contexto nas imagens protegidas;
- bloqueio de arrastar as imagens;
- botões de download continuam exclusivos do administrador.

Não há bloqueio de cliques, campos, navegação, atalhos gerais ou carregamento das propostas.

## Aprovação instantânea e finalização pelo ADM

- o clique do cliente em **Aprovar logotipo** apenas registra a proposta escolhida no servidor;
- nenhuma chamada à OpenAI, ampliação, conversão ou criação de PDF acontece durante a aprovação do cliente;
- a confirmação exibe imediatamente a animação com a logo aprovada e libera a continuidade do processo;
- dentro da animação, o cliente recebe o botão principal **PRÉVIA DE MATERIAL**;
- abaixo do botão aparece **VER COMO FICARIA SEU MATERIAL IMPRESSO**;
- o clique fecha a confirmação e abre diretamente a página de Mockups usando o projeto recém-aprovado;
- o ADM recebe o botão exclusivo **Finalizar em alta resolução**;
- somente o ADM pode gerar e baixar o JPG, PDF, arquivo de impressão e ZIP do projeto;
- o servidor bloqueia o acesso do cliente à pasta de arquivos finais, mesmo por endereço direto;
- depois da finalização, o botão do ADM muda para **Baixar JPG + PDF finais**.

## Mockups econômicos de materiais

- nova página **Mockups** disponível para cliente e ADM;
- o acesso é liberado somente quando existe um logotipo aprovado;
- o botão exibido após a aprovação leva o cliente diretamente para os mockups;
- sete modelos fixos foram adicionados a partir das imagens fornecidas:
  - cartão de visita frente e verso;
  - carteira de vacinação aberta;
  - kit de carteira de vacinação;
  - receituário de controle especial;
  - ficha de atendimento;
  - planejamento semanal;
  - receituário timbrado;
- a primeira imagem enviada à IA é a referência estrutural e a segunda é o logotipo aprovado;
- cenário, produto, perspectiva, iluminação, sombras, quantidade de páginas, posição de tabelas, grades e campos técnicos são preservados;
- toda a superfície impressa é redesenhada com a identidade do logotipo: paleta, fundos, cabeçalhos, barras, campos, linhas, bordas, ícones, padrões e grafismos;
- cachorro, gato, mascotes, flores, patas, personagens, fotos e ilustrações da referência devem ser removidos e substituídos por elementos originais coerentes com a nova marca;
- o logotipo é aplicado fielmente na posição principal e também como marca-d’água sutil nas áreas de escrita;
- uma lista de verificação no prompt impede que elementos visuais da marca anterior permaneçam no resultado;
- cada solicitação gera somente uma imagem JPEG, em qualidade `low`, com no máximo 1024 × 1024 px e compressão 72;
- as entradas também são reduzidas antes do envio para evitar processamento desnecessário;
- as prévias ficam salvas no histórico do projeto e são identificadas claramente como arquivos não destinados à impressão;
- o cliente visualiza os próprios mockups, mas continua sem acesso à pasta de alta resolução e aos ZIPs finais.

## Referências visuais na geração do logotipo

- corrigida a rota que antes utilizava apenas o resumo textual das referências;
- até cinco imagens válidas do projeto são preparadas e enviadas fisicamente junto com o prompt de geração;
- referências tipográficas selecionadas na galeria entram na mesma chamada;
- o prompt enumera cada imagem e determina que linguagem visual, construção do símbolo, proporções, tipografia e lógica de cores sejam observadas diretamente;
- a proposta continua original: nomes e símbolos existentes nas referências não devem ser copiados;
- solicitações de alteração também recebem a proposta atual como primeira imagem e as referências originais nas posições seguintes;
- o histórico registra a quantidade e os nomes das referências utilizadas;
- imagens são normalizadas em PNG e reduzidas para até 1024 px antes do envio, evitando formatos incompatíveis e processamento desnecessário.

## Gerações — acervo exclusivo do ADM

- nova página **Gerações** no menu, exibida somente para administradores;
- clientes aparecem separados em pastas, com busca por nome, e-mail, marca ou segmento;
- cada projeto mostra o logotipo aprovado, todas as propostas, todos os mockups e o estado dos arquivos finais;
- o ADM pode abrir o projeto, baixar o ZIP do projeto, baixar os JPG/PDF finais e baixar a pasta completa do cliente;
- o servidor também bloqueia a API desse acervo para contas de cliente;
- cada projeto possui uma pasta persistente em `admin-generations`, subdividida em:
  - `01-propostas-geradas`;
  - `02-logotipo-aprovado`;
  - `03-mockups-gerados`;
  - `04-arquivos-finais-adm`;
- um `manifesto.json` registra cliente, projeto, quantidades, estado de finalização e última sincronização;
- a sincronização acontece automaticamente ao criar o projeto, gerar proposta, aprovar, gerar mockup e finalizar os arquivos;
- os arquivos originais não são excluídos nem movidos: o acervo administrativo funciona como uma organização adicional segura.

## Identidade e interface

- SVG preto e SVG branco do ChatGPT adicionados aos ativos;
- PNG antigo preservado apenas por compatibilidade;
- tela de acesso, menu lateral, cabeçalho, cards, formulário, proposta, chat e responsividade refinados;
- suporte a redução de movimento respeitado;
- cache dos arquivos visuais atualizado para `8.5.4`.

## Render

- `render.yaml` incluído;
- health check em `/health`;
- build com `npm ci && npm run check`;
- execução com `npm start`;
- disco persistente montado em `/var/data`;
- `STORAGE_ROOT=/var/data/mia-logo-studio`;
- segredos solicitados durante a criação do Blueprint.

## Dependências

- `sharp` atualizado para `0.35.3`;
- auditoria das dependências de produção concluída sem vulnerabilidades conhecidas.
