# Parlamentos

Projeto Google Apps Script que monitora a pauta/ordem do dia de quatro casas
legislativas e notifica via Telegram sempre que algum assunto cadastrado é
identificado.

Casas monitoradas:

- Câmara dos Deputados
- Senado Federal
- Assembleia Legislativa do Estado do Rio de Janeiro (Alerj)
- Câmara Municipal do Rio de Janeiro (CMRJ)

## Como funciona

O projeto é um script Google Apps Script vinculado a uma planilha Google
Sheets. Nela, você cadastra os assuntos de interesse em uma aba; o script
busca periodicamente a pauta de cada casa legislativa, compara com os
assuntos cadastrados (substring, sem diferenciar maiúsculas/minúsculas ou
acentos) e envia uma mensagem no Telegram para cada item novo que bater.

Cada item é, na Câmara e no Senado, uma proposição/matéria específica da
pauta (não o evento/sessão inteiro) — a mensagem do Telegram mostra título,
ementa e, quando disponível, autor (Senado) ou relator (Câmara), além da
expressão que bateu com o assunto cadastrado e o link para mais detalhes. Na
Alerj e na CMRJ (sem API estruturada), a ementa é buscada à parte, só para o
projeto mais próximo da correspondência encontrada — autor e relator não são
extraídos nessas duas fontes, por não terem um formato confiável para isso.

Também é possível pedir, a qualquer momento, um resumo consolidado de todas
as fontes em uma única mensagem.

### Fontes de dados

| Fonte | Como é lida | Observação |
|---|---|---|
| Câmara dos Deputados | API oficial de Dados Abertos (`dadosabertos.camara.leg.br/api/v2/eventos`) | JSON estruturado, confiável |
| Senado Federal | API oficial de Dados Abertos (`legis.senado.leg.br/dadosabertos/plenario/agenda/dia/{data}.json`) | JSON estruturado, confiável |
| Alerj | Não há API pública de dados abertos. O script usa o endpoint interno que alimenta a página de Ordem do Dia (`www2.alerj.rj.gov.br/ordemdodia/pauta/?op=D&data=`), consultando um dia por vez dentro da janela configurada | Melhor esforço — depende do site não mudar de estrutura |
| Câmara Municipal do Rio | Não há API pública. O script lê a listagem do sistema legado (Lotus Domino) embutido na página de Ordem do Dia e o texto de cada documento | **Atualmente indisponível**: o servidor da CMRJ parece bloquear conexões vindas da infraestrutura do Google (timeout de conexão), mesmo respondendo normalmente a outras origens. O erro fica isolado no log de execução e não interrompe as demais fontes |

### Arquivos do projeto

- `Config.js` — constantes e leitura de configurações (Script Properties)
- `Utilitarios.js` — normalização de texto, extração de trecho, conversão de HTML para texto simples
- `PlanilhaService.js` — leitura/escrita na planilha (assuntos, controle de notificados)
- `TelegramService.js` — envio de mensagens e montagem do texto das notificações
- `FonteCamara.js`, `FonteSenado.js`, `FonteAlerj.js`, `FonteCmrj.js` — um "fetcher" por casa legislativa
- `Main.js` — menu da planilha, orquestração da verificação e gerenciamento do gatilho automático

## Pré-requisitos

- Uma conta Google.
- Um bot do Telegram: converse com o [@BotFather](https://t.me/BotFather),
  crie um bot e guarde o **token** que ele devolve. Você também vai precisar
  do `chat_id` de destino (do seu usuário, de um grupo ou de um canal) —
  existem vários tutoriais prontos sobre como obter esse id caso você nunca
  tenha feito isso.
- Para publicar o código via linha de comando (recomendado): [Node.js](https://nodejs.org/)
  e o [`clasp`](https://github.com/google/clasp), instalado globalmente:

  ```bash
  npm install -g @google/clasp
  clasp login
  ```

  Na primeira vez, pode ser necessário habilitar a "Google Apps Script API"
  em <https://script.google.com/home/usersettings>.

## Criando o projeto a partir do zero

Este repositório contém apenas o **código-fonte** do script. Ele não vem
vinculado a nenhuma planilha específica — cada pessoa que clona o projeto
cria a sua própria. O arquivo `.clasp.json` (que aponta para um projeto
Apps Script específico) fica fora do controle de versão por esse motivo
(veja `.gitignore`); você vai gerar o seu na etapa abaixo.

### Opção A — via `clasp` (linha de comando, recomendado)

1. Clone o repositório e entre na pasta:

   ```bash
   git clone <url-do-repositorio> parlamentos
   cd parlamentos
   ```

2. Crie um novo projeto Apps Script **já vinculado a uma planilha nova**:

   ```bash
   clasp create --type sheets --title "Parlamentos"
   ```

   Isso cria uma nova planilha Google Sheets no seu Drive, um projeto Apps
   Script vinculado a ela, e grava um `.clasp.json` local apontando para
   esse projeto. O comando imprime o link da planilha — guarde-o.

   > Se o comando perguntar se deseja sobrescrever `appsscript.json`,
   > responda que não (o arquivo deste repositório já está configurado).

3. Envie o código deste repositório para o projeto recém-criado:

   ```bash
   clasp push
   ```

4. Abra a planilha pelo link obtido no passo 2 (ou acesse seu Google Drive)
   e recarregue a página. Um menu **Parlamentos** deve aparecer na barra de
   menus.

### Opção B — manualmente, pelo navegador (sem instalar nada)

1. Crie uma planilha nova em [sheets.google.com](https://sheets.google.com).
2. Vá em **Extensões → Apps Script**. Isso abre um projeto de script já
   vinculado a essa planilha.
3. Apague o conteúdo do arquivo `Código.gs` padrão.
4. Para cada arquivo `.js` deste repositório (`Config.js`, `Utilitarios.js`,
   `PlanilhaService.js`, `TelegramService.js`, `FonteCamara.js`,
   `FonteSenado.js`, `FonteAlerj.js`, `FonteCmrj.js`, `Main.js`), crie um
   novo arquivo de script com o mesmo nome (ícone **+ → Script**) e cole o
   conteúdo correspondente.
5. Substitua o conteúdo de `appsscript.json` do projeto pelo deste
   repositório (no editor, ative **Ver → Mostrar arquivo de manifesto** para
   que ele apareça na lista).
6. Salve tudo e recarregue a planilha. O menu **Parlamentos** deve aparecer.

## Configuração inicial (depois de criado o projeto)

1. **Parlamentos → Configurar planilha (1ª vez)**: cria as abas necessárias.
   - **Assuntos**: coluna `Assunto` (texto livre) e `Ativo` (checkbox). Só assuntos marcados como ativos entram na busca.
   - **Notificados**: histórico de itens já notificados, usado para não enviar a mesma notificação duas vezes. É limpo automaticamente após alguns dias (configurável).
2. Preencha a aba **Assuntos** com os termos que você quer acompanhar (um por linha).
3. **Parlamentos → Definir credenciais do Telegram**: informe o token do bot e o `chat_id` de destino obtidos nos pré-requisitos.
4. Na primeira execução de qualquer item do menu, o Google vai pedir autorização para o script acessar a planilha, fazer requisições externas (`UrlFetchApp`) e gerenciar gatilhos — aceite.
5. **Parlamentos → Testar envio no Telegram**: confirma que as credenciais estão corretas e a mensagem chega.

## Uso

O menu **Parlamentos** concentra todas as ações:

| Item do menu | O que faz |
|---|---|
| Configurar planilha (1ª vez) | Cria as abas Assuntos e Notificados, se ainda não existirem |
| Definir credenciais do Telegram | Solicita e salva o token do bot e o chat_id |
| Testar envio no Telegram | Envia uma mensagem de teste |
| Verificar pautas agora | Executa a verificação manualmente: busca as 4 fontes, compara com os assuntos ativos e notifica os itens novos que derem correspondência |
| Enviar resumo diário agora | Envia uma única mensagem com o total de itens encontrados e quantos bateram em cada fonte (ou o erro, se alguma fonte falhar). Não depende do histórico de notificados |
| Ativar verificação automática (a cada hora) | Cria um gatilho de tempo que roda `verificarPautas` a cada hora |
| Desativar verificação automática | Remove esse gatilho |

### Configurações avançadas (Script Properties)

Além do token e chat_id do Telegram, é possível ajustar via **Extensões →
Apps Script → Configurações do projeto → Propriedades do script**:

- `DIAS_JANELA` (padrão `3`): quantos dias à frente da data atual são consultados nas fontes que aceitam filtro de data (Câmara e Senado).
- `DIAS_RETENCAO_NOTIFICADOS` (padrão `60`): por quantos dias um item permanece na aba Notificados antes de ser removido automaticamente.

### Acompanhando a execução

O script usa `Logger.log` para registrar o andamento de cada verificação
(início, quantos itens cada fonte retornou, correspondências encontradas,
erros). Esse log fica disponível em **Extensões → Apps Script →
Execuções**, junto com duração e status de cada chamada — não há aba própria
de log na planilha.

## Limitações conhecidas

- **Alerj e CMRJ** não têm API oficial de dados abertos para pauta/ordem do
  dia; a leitura depende da estrutura atual dos respectivos sites. Se algum
  deles mudar o layout, só o arquivo `FonteAlerj.js` ou `FonteCmrj.js`
  precisa ser revisado — as demais fontes continuam funcionando normalmente.
- **CMRJ** está atualmente inacessível a partir da infraestrutura do Google
  Apps Script (timeout de conexão), provavelmente por bloqueio de IP do lado
  do servidor da Câmara Municipal. O erro é tratado e registrado no log,
  sem impactar as demais fontes.

## Publicando alterações de código

Se você configurou o projeto pela Opção A (clasp), depois de editar os
arquivos `.js` localmente basta rodar:

```bash
clasp push
```

para enviar as mudanças ao seu projeto Apps Script. Se usou a Opção B
(manual), edite os arquivos diretamente no editor do Apps Script.
