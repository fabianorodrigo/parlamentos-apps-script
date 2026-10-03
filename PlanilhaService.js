/**
 * Leitura/escrita na planilha: aba de assuntos monitorados e controle de
 * itens já notificados (para evitar duplicidade).
 */

function getSheet(nome) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  return planilha.getSheetByName(nome) || planilha.insertSheet(nome);
}

function configurarPlanilha() {
  const abaAssuntos = getSheet(NOMES_ABAS.ASSUNTOS);
  if (abaAssuntos.getLastRow() === 0) {
    abaAssuntos.appendRow(['Assunto', 'Ativo', 'Observações']);
    abaAssuntos.appendRow(['reforma tributária', true, 'Exemplo — edite ou apague esta linha']);
    abaAssuntos.setFrozenRows(1);
    abaAssuntos.getRange('B2:B').insertCheckboxes();
    abaAssuntos.autoResizeColumns(1, 3);
  }

  const abaNotificados = getSheet(NOMES_ABAS.NOTIFICADOS);
  if (abaNotificados.getLastRow() === 0) {
    abaNotificados.appendRow([
      'ID Único', 'Fonte', 'Assuntos Correspondentes', 'Data do Evento', 'Título', 'URL', 'Notificado Em',
    ]);
    abaNotificados.setFrozenRows(1);
  }

  SpreadsheetApp.getActiveSpreadsheet().toast(
    'Abas Assuntos e Notificados prontas. Cadastre seus assuntos e defina as credenciais do Telegram no menu Parlamentos.',
    'Configuração concluída'
  );
}

function obterAssuntosAtivos() {
  const aba = getSheet(NOMES_ABAS.ASSUNTOS);
  if (aba.getLastRow() < 2) {
    return [];
  }
  const valores = aba.getRange(2, 1, aba.getLastRow() - 1, 2).getValues();
  return valores
    .filter((linha) => linha[0] && linha[1] !== false)
    .map((linha) => ({
      original: String(linha[0]).trim(),
      normalizado: normalizarTexto(linha[0]),
    }))
    .filter((assunto) => assunto.normalizado.length > 0);
}

function obterIdsNotificados() {
  const aba = getSheet(NOMES_ABAS.NOTIFICADOS);
  if (aba.getLastRow() < 2) {
    return new Set();
  }
  const valores = aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues();
  return new Set(valores.map((linha) => linha[0]));
}

function registrarNotificado(item, correspondencias) {
  const aba = getSheet(NOMES_ABAS.NOTIFICADOS);
  aba.appendRow([
    item.idUnico,
    item.fonte,
    correspondencias.map((a) => a.original).join(', '),
    item.dataEvento || '',
    item.titulo || '',
    item.url || '',
    new Date(),
  ]);
}

function limparNotificadosAntigos() {
  const aba = getSheet(NOMES_ABAS.NOTIFICADOS);
  const totalLinhas = aba.getLastRow();
  if (totalLinhas < 2) {
    return;
  }
  const diasRetencao = obterDiasRetencaoNotificados();
  const limite = new Date();
  limite.setDate(limite.getDate() - diasRetencao);

  const valores = aba.getRange(2, 1, totalLinhas - 1, 7).getValues();
  const mantidas = valores.filter((linha) => {
    const notificadoEm = linha[6];
    return !(notificadoEm instanceof Date) || notificadoEm >= limite;
  });

  if (mantidas.length === valores.length) {
    return; // nada a remover
  }

  aba.getRange(2, 1, valores.length, 7).clearContent();
  if (mantidas.length > 0) {
    aba.getRange(2, 1, mantidas.length, 7).setValues(mantidas);
  }
}

function logMensagem(nivel, mensagem) {
  Logger.log(`[${nivel}] ${mensagem}`);
}
