/**
 * Ponto de entrada do projeto: menu da planilha, disparo do monitoramento
 * e gerenciamento do gatilho (trigger) horário.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Parlamentos")
    .addItem("Configurar planilha (1ª vez)", "configurarPlanilha")
    .addItem("Definir credenciais do Telegram", "definirCredenciaisTelegram")
    .addItem("Testar envio no Telegram", "testarTelegram")
    .addSeparator()
    .addItem("Verificar pautas agora", "verificarPautas")
    .addItem("Enviar resumo diário agora", "enviarResumoDiario")
    .addSeparator()
    .addItem("Ativar verificação automática (a cada hora)", "instalarGatilho")
    .addItem("Desativar verificação automática", "removerGatilhos")
    .addToUi();
}

function definirCredenciaisTelegram() {
  const ui = SpreadsheetApp.getUi();
  const propriedades = PropertiesService.getScriptProperties();

  const respostaToken = ui.prompt(
    "Credenciais do Telegram",
    "Cole o token do bot (gerado pelo @BotFather):",
    ui.ButtonSet.OK_CANCEL,
  );
  if (respostaToken.getSelectedButton() !== ui.Button.OK) return;
  const token = respostaToken.getResponseText().trim();

  const respostaChatId = ui.prompt(
    "Credenciais do Telegram",
    "Cole o chat_id de destino (usuário, grupo ou canal):",
    ui.ButtonSet.OK_CANCEL,
  );
  if (respostaChatId.getSelectedButton() !== ui.Button.OK) return;
  const chatId = respostaChatId.getResponseText().trim();

  if (!token || !chatId) {
    ui.alert("Token e chat_id não podem ficar vazios. Nada foi salvo.");
    return;
  }

  propriedades.setProperty(CHAVES_PROPRIEDADES.TELEGRAM_BOT_TOKEN, token);
  propriedades.setProperty(CHAVES_PROPRIEDADES.TELEGRAM_CHAT_ID, chatId);
  ui.alert("Credenciais salvas com sucesso.");
}

function testarTelegram() {
  const { token, chatId } = obterCredenciaisTelegram();
  const ui = SpreadsheetApp.getUi();
  if (!token || !chatId) {
    ui.alert(
      "Defina antes as credenciais do Telegram (menu Parlamentos > Definir credenciais do Telegram).",
    );
    return;
  }
  try {
    enviarMensagemTelegram(
      token,
      chatId,
      "✅ Teste de integração do monitor de pautas parlamentares.",
    );
    ui.alert("Mensagem de teste enviada. Verifique o Telegram.");
  } catch (e) {
    ui.alert(`Falha ao enviar mensagem de teste: ${e.message}`);
  }
}

function instalarGatilho() {
  removerGatilhos();
  ScriptApp.newTrigger("verificarPautas").timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert(
    "Verificação automática ativada: será executada a cada hora.",
  );
}

function removerGatilhos() {
  ScriptApp.getProjectTriggers()
    .filter((gatilho) => gatilho.getHandlerFunction() === "verificarPautas")
    .forEach((gatilho) => ScriptApp.deleteTrigger(gatilho));
}

/**
 * Função principal: busca a pauta em todas as fontes, compara com os
 * assuntos cadastrados e notifica via Telegram os itens ainda não
 * notificados.
 */
function verificarPautas() {
  const { token, chatId } = obterCredenciaisTelegram();
  if (!token || !chatId) {
    logMensagem(
      "ERRO",
      "Credenciais do Telegram não configuradas. Use o menu Parlamentos > Definir credenciais do Telegram.",
    );
    return;
  }

  const assuntos = obterAssuntosAtivos();
  if (assuntos.length === 0) {
    logMensagem("AVISO", 'Nenhum assunto ativo cadastrado na aba "Assuntos".');
    return;
  }

  const diasJanela = obterDiasJanela();
  const jaNotificados = obterIdsNotificados();
  const inicioExecucao = Date.now();

  // O Apps Script mata a execução de forma abrupta (sem lançar exceção
  // capturável) ao chegar no limite de tempo da plataforma — o que pode
  // interromper no meio de uma busca de ementa (Alerj/CMRJ fazem várias
  // chamadas HTTP sequenciais por item) ou mesmo do envio ao Telegram,
  // deixando incerto se a mensagem chegou. Por isso verificamos a margem de
  // tempo *antes* de começar cada fonte/item: ao ficar perto do limite, paramos
  // de forma limpa e deixamos os itens restantes (ainda não registrados em
  // Notificados) para a próxima execução do gatilho horário.
  const tempoEsgotando = () =>
    Date.now() - inicioExecucao > TEMPO_LIMITE_EXECUCAO_MS;

  logMensagem(
    "INFO",
    `Iniciando verificação de pautas. ${assuntos.length} assunto(s) ativo(s), janela de ${diasJanela} dia(s).`,
  );

  const fontes = [
    {
      nome: "Câmara dos Deputados",
      buscar: () => buscarPautaCamara(diasJanela),
    },
    { nome: "Senado Federal", buscar: () => buscarPautaSenado(diasJanela) },
    { nome: "Alerj", buscar: () => buscarPautaAlerj(diasJanela) },
    { nome: "Câmara Municipal do Rio", buscar: () => buscarPautaCmrj() },
  ];

  let totalNotificacoes = 0;

  for (const fonte of fontes) {
    if (tempoEsgotando()) {
      logMensagem(
        "AVISO",
        `Tempo de execução esgotando; "${fonte.nome}" e as fontes seguintes ficam para a próxima execução.`,
      );
      break;
    }

    logMensagem("INFO", `Buscando pauta em ${fonte.nome}...`);

    let itens = [];
    try {
      itens = fonte.buscar();
    } catch (e) {
      logMensagem(
        "ERRO",
        `Falha ao buscar pauta de ${fonte.nome}: ${e.message}`,
      );
      continue;
    }

    let novos = 0;
    let notificacoesFonte = 0;

    for (const item of itens) {
      if (jaNotificados.has(item.idUnico)) continue;
      novos++;

      if (tempoEsgotando()) {
        logMensagem(
          "AVISO",
          `Tempo de execução esgotando; interrompendo ${fonte.nome} em "${item.idUnico}" — os itens restantes ficam para a próxima execução.`,
        );
        break;
      }

      const correspondencias = encontrarCorrespondencias(
        item.textoBusca,
        assuntos,
      );
      if (correspondencias.length === 0) continue;

      logMensagem(
        "INFO",
        `Correspondência em ${fonte.nome} (${item.idUnico}): ${correspondencias.map((a) => a.original).join(", ")}`,
      );

      const termoNormalizado = correspondencias[0].normalizado;
      const trechoBruto = extrairTrecho(item.textoBusca, termoNormalizado);

      if (!item.ementa && typeof item.buscarEmentaLazy === "function") {
        const posicaoMatch = localizarPosicaoCorrespondencia(
          item.textoBusca,
          termoNormalizado,
        );
        try {
          item.ementa = item.buscarEmentaLazy(posicaoMatch);
        } catch (e) {
          logMensagem(
            "AVISO",
            `Falha ao buscar ementa de ${item.idUnico}: ${e.message}`,
          );
        }
      }

      // Com a palavra-chave já visível na ementa, mostrar de novo o trecho
      // onde ela ocorre no corpo seria redundante — só mostramos o trecho
      // quando a correspondência caiu fora da ementa (ex.: no texto do
      // órgão/evento, ou quando não há ementa disponível).
      const termoJaNaEmenta =
        item.ementa &&
        contemPalavraCompleta(normalizarTexto(item.ementa), termoNormalizado);
      const trecho = termoJaNaEmenta ? "" : trechoBruto;

      try {
        enviarMensagemTelegram(
          token,
          chatId,
          montarMensagemTelegram(item, correspondencias, trecho),
        );
        registrarNotificado(item, correspondencias);
        jaNotificados.add(item.idUnico);
        totalNotificacoes++;
        notificacoesFonte++;
      } catch (e) {
        logMensagem(
          "ERRO",
          `Falha ao notificar item ${item.idUnico}: ${e.message}`,
        );
      }
    }

    logMensagem(
      "INFO",
      `${fonte.nome}: ${itens.length} item(ns) retornado(s), ${novos} novo(s), ${notificacoesFonte} notificação(ões) enviada(s).`,
    );
  }

  limparNotificadosAntigos();
  logMensagem(
    "INFO",
    `Verificação concluída. ${totalNotificacoes} notificação(ões) enviada(s).`,
  );
}

/**
 * Varre as 4 fontes e envia um único Telegram com o resumo do dia: quantos
 * itens cada fonte retornou, quantos bateram com algum assunto ativo, ou o
 * erro ocorrido, se a busca na fonte tiver falhado. Não depende do
 * histórico de "Notificados" — é só um retrato do estado atual.
 */
function enviarResumoDiario() {
  const { token, chatId } = obterCredenciaisTelegram();
  if (!token || !chatId) {
    logMensagem(
      "ERRO",
      "Credenciais do Telegram não configuradas. Use o menu Parlamentos > Definir credenciais do Telegram.",
    );
    return;
  }

  const assuntos = obterAssuntosAtivos();
  const diasJanela = obterDiasJanela();

  const fontes = [
    {
      nome: "Câmara dos Deputados",
      buscar: () => buscarPautaCamara(diasJanela),
    },
    { nome: "Senado Federal", buscar: () => buscarPautaSenado(diasJanela) },
    { nome: "Alerj", buscar: () => buscarPautaAlerj(diasJanela) },
    { nome: "Câmara Municipal do Rio", buscar: () => buscarPautaCmrj() },
  ];

  const resultados = fontes.map((fonte) => {
    try {
      const itens = fonte.buscar();
      const comCorrespondencia = itens.filter(
        (item) => encontrarCorrespondencias(item.textoBusca, assuntos).length > 0,
      ).length;
      return { nome: fonte.nome, total: itens.length, comCorrespondencia, erro: null };
    } catch (e) {
      return { nome: fonte.nome, total: null, comCorrespondencia: null, erro: e.message };
    }
  });

  const mensagem = montarMensagemResumoDiario(resultados, assuntos, diasJanela);

  try {
    enviarMensagemTelegram(token, chatId, mensagem);
    logMensagem("INFO", "Resumo diário enviado ao Telegram.");
  } catch (e) {
    logMensagem("ERRO", `Falha ao enviar resumo diário: ${e.message}`);
  }
}

function encontrarCorrespondencias(textoBusca, assuntos) {
  const normalizado = normalizarTexto(textoBusca);
  return assuntos.filter((assunto) =>
    contemPalavraCompleta(normalizado, assunto.normalizado),
  );
}
