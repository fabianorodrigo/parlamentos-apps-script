/**
 * Alerj — não possui API de dados abertos para a pauta/ordem do dia.
 * A assessoria de comunicação publica, a cada sessão, uma notícia do tipo
 * "PAUTA DE PLENÁRIO" listando os projetos em votação. Usamos o endpoint
 * JSON interno do site (usado pela listagem de notícias) para localizar
 * essas notícias e buscamos o texto completo de cada uma.
 *
 * Fonte "melhor esforço": se a Alerj mudar o layout/endpoint do site,
 * apenas esta função precisa ser revisada.
 */

function buscarPautaAlerj() {
  const url = 'https://www.alerj.rj.gov.br/Listar/ConsultarNoticias?pagina=1&limite=20&order=&consultar=true';
  const resposta = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resposta.getResponseCode() !== 200) {
    throw new Error(`Alerj respondeu ${resposta.getResponseCode()}`);
  }

  let json;
  try {
    json = JSON.parse(resposta.getContentText());
  } catch (e) {
    throw new Error('Alerj: resposta não era um JSON válido (o site pode ter mudado).');
  }

  const lista = json.Lista || [];
  const relevantes = lista.filter((noticia) =>
    /ordem do dia|pauta de plenario/.test(normalizarTexto(noticia.NmTitulo || ''))
  );

  return relevantes.map((noticia) => {
    let corpoCompleto = '';
    try {
      corpoCompleto = obterTextoNoticiaAlerj(noticia.NmLink);
    } catch (e) {
      // segue apenas com o resumo (NmDescricao) caso a página completa falhe
    }
    const resumo = decodificarEntidadesHtml(noticia.NmDescricao || '');
    return {
      fonte: 'Alerj',
      idUnico: `alerj-${noticia.Id}`,
      dataEvento: noticia.DataHoraPublicacao || '',
      titulo: decodificarEntidadesHtml(noticia.NmTitulo || ''),
      textoBusca: [noticia.NmTitulo, resumo, corpoCompleto].filter(Boolean).join('\n'),
      url: `https://www.alerj.rj.gov.br/${noticia.NmLink}`,
    };
  });
}

function obterTextoNoticiaAlerj(caminho) {
  const url = `https://www.alerj.rj.gov.br/${caminho}`;
  const resposta = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resposta.getResponseCode() !== 200) {
    return '';
  }
  return htmlParaTexto(resposta.getContentText());
}
