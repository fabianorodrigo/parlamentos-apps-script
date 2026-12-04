/**
 * Alerj — Ordem do Dia (pauta de plenário), via o endpoint interno usado
 * pela própria página pública:
 * https://www2.alerj.rj.gov.br/ordemdodia/pauta/?op=D&data=AAAA;M;D
 *
 * Esse endpoint é a fonte primária da pauta prevista para a sessão (número
 * do projeto, regime de tramitação, parecer das comissões). A ementa não
 * está nessa página — só no documento de tramitação do próprio projeto, no
 * sistema legado Domino (`scpro<legislatura>.nsf`). Buscar isso para TODOS
 * os projetos da pauta seria caro (uma pauta pode ter dezenas); por isso a
 * busca só acontece, sob demanda, para o projeto mais próximo de uma
 * correspondência já encontrada (ver `buscarEmentaAlerj`, chamada por
 * `Main.js` só no item que de fato bateu com um assunto).
 *
 * Para dias sem sessão (ou fora do calendário), o endpoint responde HTTP
 * 200 com o corpo "Erro no processamento: Unable to connect to the remote
 * server" — tratamos isso como "sem pauta nesse dia".
 *
 * Autor e relator não são extraídos: o rótulo "Autor(es):" existe no
 * documento de tramitação, mas o valor que o segue não tem formato estável
 * confirmado; relator fica dentro do texto livre do parecer da comissão,
 * sem rótulo que permita extrair com confiança. Ficam de fora da
 * notificação.
 *
 * Fonte "melhor esforço": se a Alerj mudar o layout/endpoint do site,
 * apenas este arquivo precisa ser revisado.
 */

const URL_BASE_ORDEM_DIA_ALERJ = "https://www2.alerj.rj.gov.br/ordemdodia/pauta/";
const MARCADOR_SEM_PAUTA_ALERJ = "erro no processamento";

function buscarPautaAlerj(diasJanela) {
  const itens = [];

  for (let i = 0; i <= diasJanela; i++) {
    const data = new Date();
    data.setDate(data.getDate() + i);

    const ano = Utilities.formatDate(data, "America/Sao_Paulo", "yyyy");
    const mes = Number(Utilities.formatDate(data, "America/Sao_Paulo", "M"));
    const dia = Number(Utilities.formatDate(data, "America/Sao_Paulo", "d"));
    const dataFormatada = Utilities.formatDate(data, "America/Sao_Paulo", "dd/MM/yyyy");

    const url = `${URL_BASE_ORDEM_DIA_ALERJ}?op=D&data=${ano};${mes};${dia}`;
    const resposta = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resposta.getResponseCode() !== 200) {
      continue; // falha pontual do serviço nesse dia
    }

    const html = resposta.getContentText();
    const texto = htmlParaMarkdown(html, url);
    if (!texto || texto.toLowerCase().includes(MARCADOR_SEM_PAUTA_ALERJ)) {
      continue; // sem sessão/pauta publicada para esse dia
    }

    const idDocumento = (/imprimirOrdem\(\s*(\d+)\s*\)/.exec(html) || [])[1];

    itens.push({
      fonte: "Alerj",
      idUnico: `alerj-${ano}-${mes}-${dia}`,
      dataEvento: dataFormatada,
      titulo: `Ordem do Dia - Plenário (${dataFormatada})`,
      textoBusca: texto,
      url: idDocumento
        ? `https://www2.alerj.rj.gov.br/ordemdodia/OrdemDiaPrint.aspx?id=${idDocumento}`
        : "https://www2.alerj.rj.gov.br/ordemdodia/",
      ementa: null,
      autor: null,
      relator: null,
      buscarEmentaLazy: (posicaoMatch) => buscarEmentaAlerj(texto, posicaoMatch),
    });
  }

  return itens;
}

// A Ordem do Dia real não linka o projeto direto pro Domino: usa um proxy,
// "www3.alerj.rj.gov.br/lotus_notes/default.asp?id=161&URL=<base64 do
// caminho relativo>" — sem desembrulhar isso primeiro, nunca é possível
// achar o banco Domino (`scpro<legislatura>.nsf`) da legislatura atual.
const REGEX_URL_ENVELOPADA_ALERJ =
  /lotus_notes\/default\.asp\?id=\d+&URL=([A-Za-z0-9+/]+)/i;
const REGEX_BANCO_DOMINO_ALERJ = /\/(scpro\d+\.nsf)\//i;
const REGEX_TRAMITACAO_DOCUMENTO_ALERJ = /TRAMITA[ÇC][ÃA]O DO PROJETO DE/i;
const REGEX_LINK_MARKDOWN = /\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g;
const MAX_CANDIDATOS_DOCUMENTO_ALERJ = 5;

function _urlRealDocumentoAlerj(url) {
  const correspondencia = REGEX_URL_ENVELOPADA_ALERJ.exec(url);
  if (!correspondencia) {
    return url;
  }
  try {
    let payload = correspondencia[1];
    const resto = payload.length % 4;
    if (resto) payload += '='.repeat(4 - resto);
    const caminho = Utilities.newBlob(Utilities.base64Decode(payload)).getDataAsString();
    return caminho.charAt(0) === '/' ? `https://alerjln1.alerj.rj.gov.br${caminho}` : url;
  } catch (e) {
    return url;
  }
}

/**
 * Busca a ementa do projeto de lei mais próximo de `posicaoMatch` dentro de
 * `textoDia` (a pauta inteira do dia, já em Markdown — ver
 * `buscarPautaAlerj`): localiza o link do projeto, descobre o banco Domino
 * da legislatura atual a partir dele, busca a tramitação por número/ano e
 * abre o primeiro documento candidato que tiver a seção de tramitação
 * reconhecida. Qualquer etapa que falhar devolve `null` (nunca lança) — é
 * "melhor esforço": a notificação sai sem ementa, não deixa de sair.
 */
function buscarEmentaAlerj(textoDia, posicaoMatch) {
  const link = encontrarLinkProjetoMaisProximo(textoDia, posicaoMatch);
  if (!link) {
    return null;
  }

  const urlReal = _urlRealDocumentoAlerj(link.url);
  const banco = REGEX_BANCO_DOMINO_ALERJ.exec(urlReal);
  if (!banco) {
    return null;
  }

  const numeroBase = link.numero.split('-')[0];
  const urlBusca = `https://alerjln1.alerj.rj.gov.br/${banco[1]}/vprop?SearchView&Query=${numeroBase}%2F${link.ano}`;

  let respostaBusca;
  try {
    respostaBusca = UrlFetchApp.fetch(urlBusca, { muteHttpExceptions: true });
  } catch (e) {
    return null;
  }
  if (respostaBusca.getResponseCode() !== 200) {
    return null;
  }

  const textoBusca = htmlParaMarkdown(respostaBusca.getContentText(), urlBusca);
  const candidatos = [];
  REGEX_LINK_MARKDOWN.lastIndex = 0;
  let correspondenciaLink;
  while (
    (correspondenciaLink = REGEX_LINK_MARKDOWN.exec(textoBusca)) !== null &&
    candidatos.length < MAX_CANDIDATOS_DOCUMENTO_ALERJ
  ) {
    if (candidatos.indexOf(correspondenciaLink[1]) === -1) {
      candidatos.push(correspondenciaLink[1]);
    }
  }

  for (const urlCandidato of candidatos) {
    let respostaDocumento;
    try {
      respostaDocumento = UrlFetchApp.fetch(urlCandidato, { muteHttpExceptions: true });
    } catch (e) {
      continue;
    }
    if (respostaDocumento.getResponseCode() !== 200) {
      continue;
    }
    const textoDocumento = htmlParaMarkdown(respostaDocumento.getContentText(), urlCandidato);
    if (REGEX_TRAMITACAO_DOCUMENTO_ALERJ.test(textoDocumento)) {
      return extrairEmentaDoDocumento(textoDocumento);
    }
  }

  return null;
}
