/**
 * Envio de mensagens para o Telegram via Bot API.
 */

function enviarMensagemTelegram(token, chatId, texto) {
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const opcoes = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      text: texto,
      parse_mode: 'HTML',
      disable_web_page_preview: false,
    }),
    muteHttpExceptions: true,
  };
  const resposta = UrlFetchApp.fetch(url, opcoes);
  if (resposta.getResponseCode() !== 200) {
    throw new Error(`Telegram respondeu ${resposta.getResponseCode()}: ${resposta.getContentText()}`);
  }
}

function montarMensagemTelegram(item, correspondencias, trecho) {
  const linhas = [];
  linhas.push(`🏛 <b>${escaparHtmlTelegram(item.fonte)}</b>`);
  if (item.dataEvento) {
    linhas.push(`🗓 ${escaparHtmlTelegram(item.dataEvento)}`);
  }
  linhas.push(`📌 <b>Assunto(s):</b> ${escaparHtmlTelegram(correspondencias.map((a) => a.original).join(', '))}`);
  linhas.push('');
  linhas.push(escaparHtmlTelegram(item.titulo || '(sem título)'));
  if (trecho) {
    linhas.push('');
    linhas.push(`<i>"...${escaparHtmlTelegram(trecho)}..."</i>`);
  }
  if (item.url) {
    linhas.push('');
    linhas.push(`🔗 ${item.url}`);
  }
  return linhas.join('\n');
}

function montarMensagemResumoDiario(resultados, assuntos, diasJanela) {
  const dataAtual = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
  const linhas = [];
  linhas.push(`🗞 <b>Resumo diário de pautas</b> — ${dataAtual}`);
  linhas.push(`Período consultado: hoje + ${diasJanela} dia(s) | ${assuntos.length} assunto(s) ativo(s)`);
  linhas.push('');

  resultados.forEach((r) => {
    if (r.erro) {
      linhas.push(`⚠️ <b>${escaparHtmlTelegram(r.nome)}</b>: falha na busca — ${escaparHtmlTelegram(r.erro)}`);
    } else {
      linhas.push(
        `✅ <b>${escaparHtmlTelegram(r.nome)}</b>: ${r.comCorrespondencia} com correspondência de ${r.total} item(ns) localizado(s)`
      );
    }
  });

  return linhas.join('\n');
}
