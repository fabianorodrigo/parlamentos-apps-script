/**
 * Senado Federal — API de Dados Abertos (JSON).
 * Agenda diária do plenário: um dia por chamada, formato yyyyMMdd.
 * https://legis.senado.leg.br/dadosabertos/plenario/agenda/dia/{yyyyMMdd}.json
 *
 * Cada matéria da pauta já vem, no mesmo JSON (sem chamada extra), com sua
 * ementa (`Ementa`) e autor (`NomeAutor`) — por isso um item de notificação
 * é por matéria, não por sessão inteira, para a mensagem do Telegram poder
 * mostrar a lei específica que bateu. Relator não aparece nesta agenda (só
 * na agenda de reuniões de comissão, endpoint diferente, que esta fonte não
 * busca) — fica de fora da notificação.
 *
 * Sessão sem nenhuma matéria listada (raro, mas possível) entra como um
 * único item “cru” com todo o texto da sessão, igual ao comportamento
 * anterior, para nunca desaparecer em silêncio.
 */

const URL_PAGINA_MATERIA_SENADO = 'https://www25.senado.leg.br/web/atividade/materias/-/materia';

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
      const tituloSessao = [evento.DescricaoTipoEvento || sessao.TipoSessao, evento.DescricaoEvento]
        .filter(Boolean)
        .join(' - ') || 'Sessão do Plenário';
      const dataEvento = `${sessao.Data} ${sessao.Hora || ''}`.trim();

      let materias = (sessao.Materias || {}).Materia;
      if (!materias) materias = [];
      if (!Array.isArray(materias)) materias = [materias];

      if (materias.length === 0) {
        itens.push({
          fonte: 'Senado Federal',
          idUnico: `senado-${sessao.CodigoSessao}-${sessao.Data}`,
          dataEvento,
          titulo: tituloSessao,
          textoBusca: coletarTextos(sessao).join('\n'),
          url: 'https://www25.senado.leg.br/web/atividade/sessao-plenaria',
          ementa: null,
          autor: null,
          relator: null,
        });
        return;
      }

      materias.forEach((materia, indice) => {
        const identificacao = materia.DescricaoIdentificacaoMateria || tituloSessao;
        const ementa = materia.Ementa || '';
        const autor = materia.NomeAutor || null;
        const codigoMateria = materia.CodigoMateria;

        const textoBusca = [identificacao, ementa, tituloSessao].filter(Boolean).join('\n');

        itens.push({
          fonte: 'Senado Federal',
          idUnico: `senado-${codigoMateria || `${sessao.CodigoSessao}-${indice}`}-${sessao.Data}`,
          dataEvento,
          titulo: identificacao,
          textoBusca,
          url: codigoMateria
            ? `${URL_PAGINA_MATERIA_SENADO}/${codigoMateria}`
            : 'https://www25.senado.leg.br/web/atividade/sessao-plenaria',
          ementa: ementa || null,
          autor,
          relator: null,
        });
      });
    });
  }

  return itens;
}
