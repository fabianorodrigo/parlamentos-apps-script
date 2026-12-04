# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## O que é

Projeto Google Apps Script (não Node.js — apesar de rodar em JS, a API disponível é a do Apps Script: `SpreadsheetApp`, `UrlFetchApp`, `PropertiesService`, `ScriptApp`, `Utilities`, `Logger`). Vinculado a uma planilha Google Sheets, monitora a pauta/ordem do dia de quatro casas legislativas (Câmara dos Deputados, Senado Federal, Alerj, Câmara Municipal do Rio) e notifica via Telegram quando um assunto cadastrado é encontrado.

## Comandos

Não há build, lint ou testes automatizados — é um conjunto de arquivos `.js` executados diretamente no runtime V8 do Apps Script. O fluxo de desenvolvimento é:

```bash
clasp push    # envia os arquivos .js/.json locais para o projeto Apps Script vinculado
```

- `clasp push` é o único comando de "deploy". Não existe `clasp pull` esperado neste fluxo — o repositório é a fonte da verdade.
- Para testar qualquer mudança, não há runner local: é preciso `clasp push` e então executar a função pelo editor do Apps Script (ou pelo menu **Parlamentos** na planilha) e inspecionar **Execuções** para ver os logs (`Logger.log`).
- `.clasp.json` é local por máquina/pessoa (cada um tem seu próprio projeto Apps Script + planilha) e fica fora do git — nunca assumir que existe um compartilhado nem versioná-lo.
- `.claude/settings.local.json` permite `clasp push` sem prompt de permissão.

## Arquitetura

Pipeline único, disparado por `verificarPautas()` em `Main.js` (manual pelo menu ou por um trigger horário instalado via `instalarGatilho`):

1. **Fontes** (`FonteCamara.js`, `FonteSenado.js`, `FonteAlerj.js`, `FonteCmrj.js`) — cada uma expõe uma função `buscarPauta*()` que busca HTTP (via `UrlFetchApp`) e retorna um array de itens já normalizados no mesmo formato: `{ fonte, idUnico, dataEvento, titulo, textoBusca, url, ementa, autor, relator }` (os três últimos são `null` quando a fonte não tem o dado disponível). `idUnico` é a chave de deduplicação persistida na aba Notificados — o formato varia por fonte. Na Câmara e no Senado, cada item é uma proposição/matéria da pauta estruturada (não o evento/sessão inteiro), com `ementa` e `relator` (Câmara) ou `autor` (Senado) já vindos de graça no mesmo JSON. Na Alerj/CMRJ, sem API estruturada, o item ainda é a pauta do dia inteiro (texto único) e carrega um campo opcional `buscarEmentaLazy(posicaoMatch)` — uma função que busca a ementa do projeto mais próximo da correspondência, chamada por `Main.js` só quando o item já bateu com um assunto (nunca para toda a pauta, por custo de rede).
2. **Main.js** orquestra: para cada fonte, filtra itens cujo `idUnico` já está em Notificados, roda `encontrarCorrespondencias` (palavra/frase inteira via `contemPalavraCompleta`, nunca substring solta — "água" não deve bater em "Jacarepaguá") do `textoBusca` do item contra os assuntos ativos; havendo correspondência, chama `item.buscarEmentaLazy` (se existir e `item.ementa` ainda for `null`) antes de montar e enviar a mensagem, e registra em Notificados. Antes de iniciar cada fonte e cada item, verifica `TEMPO_LIMITE_EXECUCAO_MS` (Config.js) contra o tempo decorrido da execução: perto do limite de execução do Apps Script (que mata o script sem lançar exceção capturável), para de forma limpa e deixa o restante para a próxima execução do gatilho — nunca inicia um envio ao Telegram ou uma cadeia de busca de ementa (Alerj/CMRJ) se não há mais margem de tempo seguro.
3. **PlanilhaService.js** é a única camada que lê/escreve na planilha (abas Assuntos e Notificados) — novas fontes ou lógicas não devem acessar `SpreadsheetApp` diretamente fora daqui.
4. **TelegramService.js** monta e envia a mensagem (HTML do Telegram, não HTML de página): título, ementa (quando houver), autor/relator (quando houver), a expressão que bateu com o assunto e o link.
5. **Utilitarios.js** tem as funções puras compartilhadas: `normalizarTexto` (remove acentos/caixa, usada tanto para assuntos quanto para o texto buscado), `contemPalavraCompleta`/`escaparRegex` (match por `\b...\b` sobre o texto já normalizado — garante que o assunto bate como palavra/frase inteira, nunca como substring dentro de outra palavra), `localizarPosicaoCorrespondencia` (posição, no texto original, da mesma ocorrência de palavra inteira — usada tanto por `extrairTrecho` quanto para posicionar o `buscarEmentaLazy` da Alerj/CMRJ), `htmlParaMarkdown` (converte HTML em texto preservando links como `[texto](url)` e quebras de bloco como `\n` — usada pela Alerj/CMRJ, que não têm API estruturada), `extrairTrecho` (corta em limite de palavra, nunca no meio), `encontrarLinkProjetoMaisProximo`/`extrairEmentaDoDocumento` (localizam e extraem a ementa de um documento de tramitação Domino, usadas pelo `buscarEmentaLazy` da Alerj/CMRJ), `coletarTextos` (varre recursivamente um JSON de estrutura desconhecida coletando todas as strings — usado só no item de fallback do Senado, quando uma sessão não lista nenhuma matéria).

Duas fontes têm API oficial e estruturada (Câmara, Senado); duas são scraping de "melhor esforço" contra páginas internas (Alerj, CMRJ) e documentadas como tais nos próprios arquivos — se a Alerj ou a CMRJ mudar layout/endpoint, só o respectivo `Fonte*.js` precisa ser revisado, os demais continuam funcionando (cada fonte falha isoladamente dentro do `try/catch` em `verificarPautas`/`enviarResumoDiario`, sem interromper as outras).

A CMRJ tem uma particularidade: o servidor envia cadeia de certificado TLS incompleta, por isso `FonteCmrj.js` usa `validateHttpsCertificates: false` nas opções de fetch — além disso, no momento o servidor bloqueia conexões da infraestrutura do Google (timeout), erro isolado e tratado no log.

Todas as funções, variáveis e comentários do código são em português — manter esse padrão em qualquer código novo.

Todos os arquivos top-level (`Config.js`, `Utilitarios.js`, etc.) compartilham o mesmo escopo global do Apps Script: não há imports/exports, qualquer função ou constante declarada em um arquivo é visível nos demais.
