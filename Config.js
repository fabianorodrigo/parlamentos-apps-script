/**
 * Constantes e configurações centrais do projeto.
 */

const NOMES_ABAS = {
  ASSUNTOS: 'Assuntos',
  NOTIFICADOS: 'Notificados',
};

const CHAVES_PROPRIEDADES = {
  TELEGRAM_BOT_TOKEN: 'TELEGRAM_BOT_TOKEN',
  TELEGRAM_CHAT_ID: 'TELEGRAM_CHAT_ID',
  DIAS_JANELA: 'DIAS_JANELA',
  DIAS_RETENCAO_NOTIFICADOS: 'DIAS_RETENCAO_NOTIFICADOS',
};

const PADRAO_DIAS_JANELA = 3; // quantos dias à frente buscar pauta (Câmara/Senado)
const PADRAO_DIAS_RETENCAO_NOTIFICADOS = 60; // por quantos dias manter o histórico de notificados

// Margem de segurança antes do limite de execução do Apps Script (6 minutos
// para a maioria das contas) — ver uso em `verificarPautas` (Main.js).
const TEMPO_LIMITE_EXECUCAO_MS = 5 * 60 * 1000;

function obterPropriedade(chave, valorPadrao) {
  const valor = PropertiesService.getScriptProperties().getProperty(chave);
  return valor === null || valor === '' ? valorPadrao : valor;
}

function obterCredenciaisTelegram() {
  return {
    token: obterPropriedade(CHAVES_PROPRIEDADES.TELEGRAM_BOT_TOKEN, ''),
    chatId: obterPropriedade(CHAVES_PROPRIEDADES.TELEGRAM_CHAT_ID, ''),
  };
}

function obterDiasJanela() {
  return Number(obterPropriedade(CHAVES_PROPRIEDADES.DIAS_JANELA, PADRAO_DIAS_JANELA));
}

function obterDiasRetencaoNotificados() {
  return Number(
    obterPropriedade(CHAVES_PROPRIEDADES.DIAS_RETENCAO_NOTIFICADOS, PADRAO_DIAS_RETENCAO_NOTIFICADOS)
  );
}
