# Alterações da V8.7

## Atualização V8.7.5

- catálogo padronizado em sete materiais por linha no computador, evitando que profissões com poucos modelos exibam cards gigantes;
- adaptação progressiva para quatro colunas em notebooks, três em tablets e duas em celulares;
- oito novas imagens-base adicionadas exclusivamente ao banco da profissão Advogado;
- catálogo ampliado para 104 modelos, preservando as separações por profissão.

## Atualização V8.7.4

- importadas 77 novas imagens-base, preservando cada arquivo dentro da pasta da respectiva profissão;
- o catálogo passa a oferecer 96 modelos no total, sendo 19 veterinários e 77 distribuídos em outras 16 profissões;
- Advogado continua visível como categoria, mas sem misturar imagens de outras áreas enquanto não houver modelos próprios;
- a seleção de materiais agora é múltipla: 1 item gera somente o mockup individual e 2 ou mais geram somente um kit;
- o kit usa exatamente os modelos selecionados, todos da mesma profissão, reunidos em uma única imagem e em uma única chamada da API;
- navegador e servidor avisam quando a quantidade selecionada não corresponde ao tipo de geração;
- a tela de login e cadastro fica centralizada e empilhada corretamente em celulares;
- no celular, a conversa com a MIA fica disponível em todas as páginas por um botão flutuante brilhante no canto inferior direito;
- a conversa abre e fecha sem perder o histórico do projeto atual;
- o painel flutuante usa o mesmo histórico salvo no servidor, evitando duas conversas diferentes;
- a espera do mockup exibe uma animação leve de materiais recebendo a identidade visual;
- as mensagens durante a geração do logotipo percorrem um ciclo contínuo, em vez de pararem no último texto;
- Veterinário passa a ser a primeira profissão apresentada;
- as imagens de materiais são organizadas de duas em duas em todos os tamanhos de celular.

## Correção V8.7.2

- corrigido o menu hambúrguer que recebia os cliques, mas continuava oculto por uma regra antiga de `display`;
- navegação lateral móvel com botão de fechar, fundo clicável, tecla Esc, foco acessível e fechamento automático após escolher uma página;
- interface consolidada para celulares pequenos, celulares grandes, tablets, notebooks e monitores;
- cards, formulários, grades de mockups, área administrativa de Gerações, página comercial e janelas modais se reorganizam sem corte lateral;
- tela de acesso e cadastro adaptada para largura reduzida e aparelhos com pouca altura;
- testes de regressão agora verificam a estrutura e a precedência das regras responsáveis pelo menu móvel.

## Correção V8.7.1

- o seletor de profissão agora é parte fixa da página, e não apenas um bloco criado depois pelo JavaScript;
- nenhuma imagem-base aparece ao abrir a página de Mockups;
- os materiais são carregados somente depois do clique em uma profissão;
- ao escolher **Veterinário**, aparecem exclusivamente os 19 materiais veterinários fornecidos;
- a imagem escolhida continua sendo enviada como a primeira referência da chamada de edição, junto do prompt, enquanto o logotipo aprovado é enviado como a segunda referência;
- a versão dos arquivos de interface foi alterada para impedir reaproveitamento do catálogo antigo pelo navegador.

## Catálogo por profissão

A página de Mockups agora organiza os materiais por profissão. Foram cadastradas as categorias:

- Advogado;
- Agrônomo;
- Contador;
- Corretor de Imóveis;
- Dentista;
- Eletricista;
- Esteticista;
- Fisioterapeuta;
- Fonoaudiólogo;
- Fotógrafo;
- Jardinagem;
- Médico;
- Nutricionista;
- Personal Trainer;
- Psicólogo;
- Segurança do Trabalho;
- Taxista;
- Veterinário.

Veterinário permanece em primeiro lugar. As coleções importadas aparecem somente após a profissão correspondente ser escolhida e nunca compartilham imagens entre áreas. Advogado permanece como **em breve** até receber modelos próprios.

## Coleção Veterinário

As novas imagens fornecidas substituem os sete modelos anteriores no catálogo. A coleção contém 19 materiais:

1. cartão de visita — frente e verso;
2. anamnese veterinária;
3. pasta personalizada;
4. carteira de vacinação — painel completo;
5. carteirinha de vacinação — aberta;
6. receituário timbrado;
7. termo de retirada — banho e tosa;
8. termo de responsabilidade — eutanásia;
9. termo de autorização — internação;
10. termo de consentimento cirúrgico;
11. requisição de exames laboratoriais;
12. recibo veterinário;
13. receituário simples;
14. planejamento semanal;
15. ficha de atendimento veterinário;
16. encaminhamento veterinário;
17. receituário de controle especial;
18. cartão digital para celular;
19. atestado de saúde para viagem.

## Identidade visual sem redesenhar o material

O gerador individual permanece com o mesmo fluxo técnico da V8.6.3. Cada nova imagem funciona como molde bloqueado:

- não muda produto, páginas, formato, dimensões, margens, cenário ou perspectiva;
- não cria, remove, desloca ou redimensiona tabelas, linhas, colunas, campos ou textos técnicos;
- troca somente o logotipo e os dados comerciais da marca;
- extrai a paleta do logotipo aprovado;
- aplica essa paleta nas faixas, cabeçalhos, bordas, linhas e preenchimentos que já existem nas tabelas;
- mantém contraste e legibilidade;
- aplica marca-d’água somente no plano de fundo do material, atrás do conteúdo.

## Kit veterinário com uma única base

O kit de cartão, receituário, carteira de vacinação, ficha de atendimento e planejamento semanal não monta mais um painel temporário com cinco imagens. A API recebe:

1. uma imagem-base única, já composta com os cinco materiais;
2. o logotipo aprovado.

O servidor faz uma única chamada de geração, recebe uma única imagem final em qualidade econômica e salva um único arquivo de mockup. A aprovação instantânea, a área de Gerações do ADM, o atendimento pelo WhatsApp, a compra no site e a alta resolução exclusiva do administrador continuam preservados.
