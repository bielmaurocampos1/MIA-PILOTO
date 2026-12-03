# Alterações da V8.6

## Atualização comercial V8.6.3

O botão **Quero produzir este material** agora abre uma página completa de continuidade comercial. Nela, o cliente pode escolher:

- **ATENDIMENTO HUMANIZADO**, com mensagem pronta para o WhatsApp da MultixPrint;
- **COMPRAR DIRETO NO SITE**, acessando o site oficial;
- envio opcional dos detalhes de quantidade e acabamento ao ADM.

A página mantém o mockup escolhido em destaque e lembra o cliente de informar: **“Meu logotipo foi criado e aprovado no MIA.”**

O kit de cinco materiais agora começa assim que o usuário clica em **GERAR KIT EM 1 IMAGEM**, sem popup de confirmação. Todos os fluxos de geração exibem um aviso claro de que a IA pode cometer erros e orientam a conferir o resultado, gerar novamente ou solicitar uma alteração.

## Base correta preservada

O fluxo do gerador individual de mockups da V8.5 continua preservado, incluindo referências, parâmetros, uma única chamada de imagem e composição. Não existe camada branca, cartão artificial, reaplicação posterior do logotipo nem segunda tentativa automática. Na V8.6.3, somente as instruções de edição foram refinadas para impedir alterações indevidas no molde técnico.

## Molde técnico bloqueado — V8.6.3

O mockup individual e o kit completo agora seguem regras explícitas:

- preservar exatamente dimensões visuais, páginas, peças, margens, perspectiva e cenário;
- manter todas as tabelas, linhas, colunas, células, campos, textos técnicos, horários e áreas de assinatura;
- não simplificar, reconstruir, mover, criar ou remover áreas funcionais;
- alterar somente a paleta nos elementos gráficos existentes, o logotipo, os dados comerciais e os detalhes decorativos dentro das áreas já reservadas;
- aplicar marca-d’água exclusivamente no plano de fundo do material, atrás do conteúdo, sem cobrir tabelas, campos, linhas ou textos;
- quando houver ilustração pertencente à marca de exemplo, substituí-la somente dentro da mesma área, escala e posição, sem afetar o layout.

## Kit completo em uma única imagem

O botão **GERAR KIT EM 1 IMAGEM** cria uma única fotografia comercial contendo:

- cartão de visita;
- receituário ou papel timbrado;
- carteira de vacinação;
- ficha de atendimento;
- planejamento semanal.

O servidor faz somente uma chamada de geração de imagem e salva somente um mockup final. Os cinco materiais aparecem juntos em uma cena coesa sobre a mesma mesa, com perspectiva, luz e sombras naturais. A interface não mostra mais progresso de cinco gerações e não cria cinco arquivos separados.

## Linha do tempo do projeto

Cliente e ADM acompanham Briefing, Proposta, Revisão, Aprovação, Mockups e Finalização ADM. A aprovação do cliente continua imediata; a alta resolução permanece fora desse clique e exclusiva do administrador.

## Solicitação comercial

Cada mockup possui o botão **Quero produzir este material**. O cliente informa quantidade, acabamento, tamanho e observações. O pedido é salvo no projeto, enviado ao ADM e pode ser acompanhado pelos estados Novo, Em análise, Orçamento enviado, Aprovado, Em produção, Concluído ou Cancelado.

## Gerações avançadas no ADM

A página exclusiva do ADM agora oferece:

- busca e filtros por cliente, etapa, período e arquivamento;
- favoritos e observações internas;
- linha do tempo por projeto;
- logotipo aprovado, propostas, mockups e solicitações de orçamento;
- status comercial editável;
- WhatsApp do cliente;
- arquivamento reversível, sem apagar arquivos;
- download do kit completo, da pasta do projeto, da pasta do cliente e dos finais prontos.

Cada projeto usa as pastas:

- `01-propostas-geradas`;
- `02-logotipo-aprovado`;
- `03-mockups-gerados`;
- `04-arquivos-finais-adm`;
- `05-solicitacoes-orcamento`.

## Segurança e compatibilidade

- o cliente pode visualizar suas propostas e seus mockups;
- a proteção permanece limitada ao download casual das artes;
- os cliques, campos, navegação e carregamento das imagens continuam livres;
- ZIPs, alta resolução, PDF, finalização, notas internas e downloads do acervo são exclusivos do ADM;
- projetos anteriores continuam compatíveis.
