/**
 * Senado Federal — API de Dados Abertos (JSON).
 * Agenda diária do plenário: um dia por chamada, formato yyyyMMdd.
 * https://legis.senado.leg.br/dadosabertos/plenario/agenda/dia/{yyyyMMdd}.json
 */

function buscarPautaSenado(diasJanela) {
  const itens = [];

  for (let i = 0; i <= diasJanela; i++) {
    const data = new Date();
    data.setDate(data.getDate() + i);
    const dataStr = Utilities.formatDate(data, 'America/Sao_Paulo', 'yyyyMMdd');
    const url = `https://legis.senado.leg.br/dadosabertos/plenario/agenda/dia/${dataStr}.json`;

    const resposta = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resposta.getResponseCode() !== 200) {
      continue; // dia sem agenda publicada
    }

    let json;
    try {
      json = JSON.parse(resposta.getContentText());
    } catch (e) {
      continue;
    }

    const agenda = json.AgendaPlenario;
    if (!agenda || !agenda.Sessoes) {
      continue;
    }

    let sessoes = agenda.Sessoes.Sessao;
    if (!sessoes) continue;
    if (!Array.isArray(sessoes)) sessoes = [sessoes];

    sessoes.forEach((sessao) => {
      const evento = sessao.Evento || {};
      const titulo = [evento.DescricaoTipoEvento || sessao.TipoSessao, evento.DescricaoEvento]
        .filter(Boolean)
        .join(' - ');
      const textoBusca = coletarTextos(sessao).join('\n');
      itens.push({
        fonte: 'Senado Federal',
        idUnico: `senado-${sessao.CodigoSessao}-${sessao.Data}`,
        dataEvento: `${sessao.Data} ${sessao.Hora || ''}`.trim(),
        titulo: titulo || 'Sessão do Plenário',
        textoBusca,
        url: 'https://www25.senado.leg.br/web/atividade/sessao-plenaria',
      });
    });
  }

  return itens;
}
