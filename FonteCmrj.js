/**
 * Câmara Municipal do Rio de Janeiro — não possui API de dados abertos.
 * A página pública de Ordem do Dia (camara.rio) embute um iframe apontando
 * para o sistema legado (Lotus Domino) que lista os documentos de Ordem do
 * Dia de cada sessão. Buscamos essa listagem e, para cada sessão, o texto
 * completo do documento (que traz os projetos de lei e ementas em votação).
 *
 * A ementa de cada projeto não está na Ordem do Dia em si — só no documento
 * do próprio projeto, linkado de lá. Buscar isso para todos os projetos da
 * pauta seria caro; por isso a busca só acontece, sob demanda, para o
 * projeto mais próximo de uma correspondência já encontrada (ver
 * `buscarEmentaCmrj`, chamada por `Main.js` só no item que de fato bateu
 * com um assunto) — mais simples que na Alerj porque aqui o link já aponta
 * direto para o documento do projeto, sem etapa de busca intermediária.
 *
 * Autor e relator não são extraídos: mesma limitação da Alerj (sistema
 * legado idêntico) — ficam de fora da notificação.
 *
 * Fonte "melhor esforço": se a CMRJ mudar o sistema legado, apenas esta
 * função precisa ser revisada.
 */

const URL_LISTAGEM_ORDEM_DIA_CMRJ =
  "https://aplicnt.camara.rj.gov.br/APL/Legislativos/ordemdia.nsf/Formularios/OrdemInt?OpenDocument&Start=1&Count=15&ExpandView";

const REGEX_LINHA_ORDEM_DIA_CMRJ =
  /<a href="([^"]*ordemdia\.nsf[^"]*OpenDocument)">(\d{2}\/\d{2}\/\d{4})<\/a><\/font><\/td><td nowrap><font[^>]*>([^<]*)<\/font><\/td><td nowrap><font[^>]*>([^<]*)<\/font><\/td><td nowrap><img[^>]*><\/td><td nowrap><font[^>]*>\s*([^<]*)<\/font>/gs;

const URL_BASE_CMRJ = 'https://aplicnt.camara.rj.gov.br';

// o servidor da CMRJ envia uma cadeia de certificado TLS incompleta
// (falta o intermediário da Sectigo); sem isso o UrlFetchApp recusa a
// conexão com "Endereço não disponível"
const OPCOES_FETCH_CMRJ = {
  muteHttpExceptions: true,
  validateHttpsCertificates: false,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  },
};

function buscarPautaCmrj() {
  const resposta = UrlFetchApp.fetch(
    URL_LISTAGEM_ORDEM_DIA_CMRJ,
    OPCOES_FETCH_CMRJ,
  );
  if (resposta.getResponseCode() !== 200) {
    throw new Error(`CMRJ respondeu ${resposta.getResponseCode()}`);
  }

  const linhas = extrairLinhasOrdemDiaCmrj(resposta.getContentText());

  return linhas.map((linha) => {
    const urlDocumento = `${URL_BASE_CMRJ}${linha.href}`;
    let corpo = "";
    try {
      const respostaDocumento = UrlFetchApp.fetch(urlDocumento, OPCOES_FETCH_CMRJ);
      if (respostaDocumento.getResponseCode() === 200) {
        corpo = htmlParaMarkdown(respostaDocumento.getContentText(), urlDocumento);
      }
    } catch (e) {
      // segue apenas com os metadados da listagem
    }
    const titulo = `Ordem do Dia - ${linha.tipoSessao} (${linha.data} ${linha.hora})`;
    return {
      fonte: "Câmara Municipal do Rio",
      idUnico: `cmrj-${linha.href}`,
      dataEvento: `${linha.data} ${linha.hora}`,
      titulo,
      textoBusca: `${titulo}\n${corpo}`,
      url: urlDocumento,
      ementa: null,
      autor: null,
      relator: null,
      buscarEmentaLazy: (posicaoMatch) => buscarEmentaCmrj(corpo, posicaoMatch),
    };
  });
}

function extrairLinhasOrdemDiaCmrj(html) {
  const linhas = [];
  let correspondencia;
  REGEX_LINHA_ORDEM_DIA_CMRJ.lastIndex = 0;
  while ((correspondencia = REGEX_LINHA_ORDEM_DIA_CMRJ.exec(html)) !== null) {
    linhas.push({
      href: correspondencia[1],
      data: correspondencia[2],
      hora: correspondencia[3].trim(),
      tipoSessao: correspondencia[5].trim(),
    });
  }
  return linhas;
}

/**
 * Busca a ementa do projeto de lei mais próximo de `posicaoMatch` dentro de
 * `textoSessao` (o corpo do documento da sessão, já em Markdown — ver
 * `buscarPautaCmrj`): o link do projeto já aponta direto para o documento
 * de tramitação dele (sem etapa de busca, diferente da Alerj). Qualquer
 * falha devolve `null` (nunca lança) — "melhor esforço": a notificação sai
 * sem ementa, não deixa de sair.
 */
function buscarEmentaCmrj(textoSessao, posicaoMatch) {
  const link = encontrarLinkProjetoMaisProximo(textoSessao, posicaoMatch);
  if (!link) {
    return null;
  }

  let resposta;
  try {
    resposta = UrlFetchApp.fetch(link.url, OPCOES_FETCH_CMRJ);
  } catch (e) {
    return null;
  }
  if (resposta.getResponseCode() !== 200) {
    return null;
  }

  const textoDocumento = htmlParaMarkdown(resposta.getContentText(), link.url);
  return extrairEmentaDoDocumento(textoDocumento);
}
