/**
 * Câmara dos Deputados — API de Dados Abertos (JSON, sem autenticação).
 * https://dadosabertos.camara.leg.br/api/v2/eventos
 *
 * Além da lista de eventos, buscamos a pauta estruturada de cada um
 * (`/eventos/{id}/pauta`, uma requisição por evento, em paralelo via
 * `UrlFetchApp.fetchAll`): cada item já vem com a ementa da proposição e o
 * relator designado, prontos — sem precisar inferir isso do texto livre do
 * evento. Quando um evento não tem pauta estruturada (ainda não publicada,
 * ou pauta só por documento anexado), ele entra como um único item “cru”,
 * igual ao comportamento anterior, para nunca desaparecer em silêncio.
 *
 * Autor não é um campo desta pauta (nem desta API, de forma barata) — fica
 * de fora da notificação mesmo quando a proposição tem ementa/relator.
 */

const API_EVENTOS_CAMARA = 'https://dadosabertos.camara.leg.br/api/v2/eventos';
const URL_PAGINA_EVENTO_CAMARA = 'https://www.camara.leg.br/evento-legislativo';
const URL_FICHA_TRAMITACAO_CAMARA = 'https://www.camara.leg.br/proposicoesWeb/fichadetramitacao';

function buscarPautaCamara(diasJanela) {
  const hoje = new Date();
  const fim = new Date();
  fim.setDate(hoje.getDate() + diasJanela);

  const url =
    API_EVENTOS_CAMARA +
    `?dataInicio=${formatarDataISO(hoje)}` +
    `&dataFim=${formatarDataISO(fim)}` +
    '&ordem=ASC&ordenarPor=dataHoraInicio&itens=100';

  const resposta = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resposta.getResponseCode() !== 200) {
    throw new Error(`Câmara dos Deputados respondeu ${resposta.getResponseCode()}`);
  }

  const json = JSON.parse(resposta.getContentText());
  const eventos = json.dados || [];
  const pautasPorEvento = buscarPautasEstruturadasCamara(eventos.map((evento) => evento.id));

  const itens = [];
  eventos.forEach((evento) => {
    const orgaosNomes = (evento.orgaos || []).map((o) => `${o.nome} (${o.sigla})`).join('; ');
    const tituloEvento = `${evento.descricaoTipo || 'Evento'}${orgaosNomes ? ' - ' + orgaosNomes : ''}`;
    const urlEvento = evento.urlRegistro || `${URL_PAGINA_EVENTO_CAMARA}/${evento.id}`;
    const itensPauta = pautasPorEvento[evento.id] || [];

    if (itensPauta.length === 0) {
      const textoBusca = [evento.descricaoTipo, evento.descricao, orgaosNomes].filter(Boolean).join('\n');
      itens.push({
        fonte: 'Câmara dos Deputados',
        idUnico: `camara-evento-${evento.id}`,
        dataEvento: evento.dataHoraInicio,
        titulo: tituloEvento,
        textoBusca,
        url: urlEvento,
        ementa: null,
        autor: null,
        relator: null,
      });
      return;
    }

    itensPauta.forEach((itemPauta, indice) => {
      const proposicao = itemPauta.proposicao_ || {};
      // Quando o item da pauta é o parecer do relator (PRL), a proposição que
      // importa é a original (`proposicaoRelacionada_`), não a do parecer.
      const relacionada = itemPauta.proposicaoRelacionada_ || {};
      const ementa = relacionada.ementa || proposicao.ementa || '';
      const idProposicao = relacionada.id || proposicao.id;

      const relatorObj = itemPauta.relator || {};
      let relator = null;
      if (relatorObj.nome) {
        const legenda = [relatorObj.siglaPartido, relatorObj.siglaUf].filter(Boolean).join('/');
        relator = legenda ? `${relatorObj.nome} (${legenda})` : relatorObj.nome;
      }

      const identificacao =
        itemPauta.titulo ||
        [proposicao.siglaTipo, proposicao.numero ? `${proposicao.numero}/${proposicao.ano}` : '']
          .filter(Boolean)
          .join(' ') ||
        'Item da pauta';

      const textoBusca = [identificacao, ementa, tituloEvento].filter(Boolean).join('\n');

      itens.push({
        fonte: 'Câmara dos Deputados',
        idUnico: `camara-${idProposicao || `${evento.id}-${indice}`}`,
        dataEvento: evento.dataHoraInicio,
        titulo: `${identificacao} - ${tituloEvento}`,
        textoBusca,
        url: idProposicao
          ? `${URL_FICHA_TRAMITACAO_CAMARA}?idProposicao=${idProposicao}`
          : urlEvento,
        ementa: ementa || null,
        autor: null,
        relator,
      });
    });
  });

  return itens;
}

/**
 * {idEvento: [itens da pauta estruturada]} para cada evento, buscados em
 * paralelo (uma única chamada `fetchAll`, não uma por evento) — evento sem
 * pauta estruturada publicada (ou com falha na busca) fica de fora do mapa,
 * nunca lança erro: quem chama trata a ausência como "sem pauta estruturada
 * para este evento".
 */
function buscarPautasEstruturadasCamara(idsEventos) {
  if (idsEventos.length === 0) {
    return {};
  }

  const requisicoes = idsEventos.map((id) => ({
    url: `${API_EVENTOS_CAMARA}/${id}/pauta`,
    muteHttpExceptions: true,
  }));

  let respostas;
  try {
    respostas = UrlFetchApp.fetchAll(requisicoes);
  } catch (e) {
    return {};
  }

  const resultado = {};
  respostas.forEach((resposta, indice) => {
    if (resposta.getResponseCode() !== 200) {
      return;
    }
    try {
      const corpo = JSON.parse(resposta.getContentText());
      resultado[idsEventos[indice]] = corpo.dados || [];
    } catch (e) {
      // pauta malformada para este evento: segue sem ela.
    }
  });
  return resultado;
}
