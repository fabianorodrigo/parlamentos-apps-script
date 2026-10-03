/**
 * Câmara dos Deputados — API de Dados Abertos (JSON, sem autenticação).
 * https://dadosabertos.camara.leg.br/api/v2/eventos
 */

function buscarPautaCamara(diasJanela) {
  const hoje = new Date();
  const fim = new Date();
  fim.setDate(hoje.getDate() + diasJanela);

  const url =
    'https://dadosabertos.camara.leg.br/api/v2/eventos' +
    `?dataInicio=${formatarDataISO(hoje)}` +
    `&dataFim=${formatarDataISO(fim)}` +
    '&ordem=ASC&ordenarPor=dataHoraInicio&itens=100';

  const resposta = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resposta.getResponseCode() !== 200) {
    throw new Error(`Câmara dos Deputados respondeu ${resposta.getResponseCode()}`);
  }

  const json = JSON.parse(resposta.getContentText());
  const eventos = json.dados || [];

  return eventos.map((evento) => {
    const orgaosNomes = (evento.orgaos || []).map((o) => `${o.nome} (${o.sigla})`).join('; ');
    const textoBusca = [evento.descricaoTipo, evento.descricao, orgaosNomes].filter(Boolean).join('\n');
    return {
      fonte: 'Câmara dos Deputados',
      idUnico: `camara-${evento.id}`,
      dataEvento: evento.dataHoraInicio,
      titulo: `${evento.descricaoTipo || 'Evento'}${orgaosNomes ? ' - ' + orgaosNomes : ''}`,
      textoBusca,
      url: evento.urlRegistro || `https://www.camara.leg.br/evento-legislativo/${evento.id}`,
    };
  });
}
