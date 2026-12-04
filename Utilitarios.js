/**
 * Funções utilitárias genéricas: normalização de texto, extração de trechos,
 * conversão de HTML para Markdown (preservando links) e localização de
 * referências a projetos de lei dentro desse texto.
 */

function normalizarTexto(texto) {
  return (texto || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Percorre recursivamente um objeto/array e coleta todos os valores de
 * texto (ignorando nomes de chaves), retornando-os concatenados.
 * Útil para varrer respostas JSON com estrutura variável (ex.: Senado).
 */
function coletarTextos(valor, lista) {
  lista = lista || [];
  if (valor === null || valor === undefined) {
    return lista;
  }
  if (typeof valor === 'string') {
    lista.push(valor);
  } else if (Array.isArray(valor)) {
    valor.forEach((item) => coletarTextos(item, lista));
  } else if (typeof valor === 'object') {
    Object.keys(valor).forEach((chave) => coletarTextos(valor[chave], lista));
  }
  return lista;
}

function escaparRegex(texto) {
  return (texto || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Um assunto cadastrado só "bate" com o texto quando ocorre como palavra (ou
 * frase) inteira, nunca como substring dentro de outra palavra — ex.: o
 * assunto "água" não deve bater com "Jacarepaguá" (que contém "agua" como
 * substring depois de normalizado, mas não como palavra). `\b` funciona bem
 * aqui porque, após `normalizarTexto`, o texto já está em ASCII
 * minúsculo/sem acento, então toda letra conta como caractere de palavra.
 */
function contemPalavraCompleta(textoNormalizado, termoNormalizado) {
  if (!termoNormalizado) return false;
  const regex = new RegExp(`\\b${escaparRegex(termoNormalizado)}\\b`);
  return regex.test(textoNormalizado);
}

/**
 * Posição (no texto original, não normalizado) da ocorrência de
 * `termoNormalizado` como palavra inteira (ver `contemPalavraCompleta`) —
 * busca feita de forma normalizada (sem acento/caixa), mas a posição é
 * devolvida no índice do texto original, assumindo que a normalização não
 * altera o comprimento da string (verdade para o alfabeto usado nestas
 * fontes). `-1` quando não há ocorrência como palavra inteira.
 */
function localizarPosicaoCorrespondencia(textoOriginal, termoNormalizado) {
  const normalizado = normalizarTexto(textoOriginal || '');
  const regex = new RegExp(`\\b${escaparRegex(termoNormalizado)}\\b`);
  const correspondencia = regex.exec(normalizado);
  return correspondencia ? correspondencia.index : -1;
}

/**
 * Extrai um trecho de contexto ao redor da primeira ocorrência de
 * `termoNormalizado` dentro do texto original (a busca é feita de forma
 * normalizada, mas o trecho retornado preserva o texto original). As bordas
 * do trecho são ajustadas para o espaço mais próximo, para não cortar no
 * meio de uma palavra.
 */
function extrairTrecho(textoOriginal, termoNormalizado, raio) {
  raio = raio || 140;
  const original = (textoOriginal || '').toString();
  const posicao = localizarPosicaoCorrespondencia(original, termoNormalizado);
  if (posicao === -1) {
    return '';
  }
  let inicio = Math.max(0, posicao - raio);
  let fim = Math.min(original.length, posicao + termoNormalizado.length + raio);

  if (inicio > 0) {
    const espaco = original.indexOf(' ', inicio);
    if (espaco !== -1 && espaco < posicao) {
      inicio = espaco + 1;
    }
  }
  if (fim < original.length) {
    const espaco = original.lastIndexOf(' ', fim);
    if (espaco !== -1 && espaco > posicao) {
      fim = espaco;
    }
  }

  return original.substring(inicio, fim).replace(/\s+/g, ' ').trim();
}

const ENTIDADES_HTML = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â',
  atilde: 'ã', Atilde: 'Ã', auml: 'ä', Auml: 'Ä',
  eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë',
  iacute: 'í', Iacute: 'Í', igrave: 'ì', Igrave: 'Ì', icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï',
  oacute: 'ó', Oacute: 'Ó', ograve: 'ò', Ograve: 'Ò', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ', ouml: 'ö', Ouml: 'Ö',
  uacute: 'ú', Uacute: 'Ú', ugrave: 'ù', Ugrave: 'Ù', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü',
  ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ',
  hellip: '…', ldquo: '"', rdquo: '"', lsquo: "'", rsquo: "'", mdash: '—', ndash: '–',
};

function decodificarEntidadesHtml(texto) {
  return (texto || '')
    .replace(/&([a-zA-Z]+);/g, (correspondencia, nome) =>
      Object.prototype.hasOwnProperty.call(ENTIDADES_HTML, nome) ? ENTIDADES_HTML[nome] : correspondencia
    )
    .replace(/&#(\d+);/g, (_, codigo) => String.fromCharCode(Number(codigo)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, codigo) => String.fromCharCode(parseInt(codigo, 16)));
}

/**
 * Resolve uma URL possivelmente relativa (ex.: "/caminho") contra uma URL
 * base absoluta — versão simplificada (não trata "..", só o caso comum de
 * caminho começando com "/" ou já absoluto) o bastante para os sistemas
 * legados (Lotus Domino) da Alerj/CMRJ, que só emitem links relativos à
 * própria origem.
 */
function resolverUrlRelativa(baseUrl, urlRelativa) {
  const url = (urlRelativa || '').trim();
  if (!url || /^https?:\/\//i.test(url)) {
    return url;
  }
  const origem = /^(https?:\/\/[^/]+)/i.exec(baseUrl || '');
  if (!origem) {
    return url;
  }
  return url.charAt(0) === '/' ? `${origem[1]}${url}` : `${origem[1]}/${url}`;
}

const REGEX_TAG_HTML = /<[^>]+>/g;
const REGEX_LINK_HTML = /<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
const REGEX_QUEBRA_BLOCO_HTML = /<br\s*\/?>|<\/?(?:p|div|li|ul|ol|tr|table|h[1-6])(?:\s[^>]*)?>/gi;

/**
 * Converte HTML em texto simples, preservando hiperlinks como `[texto](url)`
 * e quebras de linha nos limites de blocos (`<p>`, `<div>`, `<li>`, `<br>`
 * etc.) — ao contrário de descartar as tags sem mais, preserva a referência
 * a projetos de lei linkados no meio da pauta (necessário para localizar o
 * link do projeto mais próximo de uma correspondência, ver
 * `encontrarLinkProjetoMaisProximo`) e evita que itens de pauta distintos
 * (cada um numa linha/célula da página de origem) virem um único parágrafo
 * sem nenhuma quebra.
 *
 * Quando `baseUrl` é informado, hrefs relativos são resolvidos para URL
 * absoluta (ver `resolverUrlRelativa`).
 */
function htmlParaMarkdown(html, baseUrl) {
  const semScripts = (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const comLinks = semScripts.replace(REGEX_LINK_HTML, (_, href, interno) => {
    let url = decodificarEntidadesHtml(href).trim();
    if (url && baseUrl) {
      url = resolverUrlRelativa(baseUrl, url);
    }
    const texto = decodificarEntidadesHtml(interno.replace(REGEX_TAG_HTML, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    return url && texto ? `[${texto}](${url})` : texto;
  });

  const comQuebras = comLinks.replace(REGEX_QUEBRA_BLOCO_HTML, '\n');
  const semTags = comQuebras.replace(REGEX_TAG_HTML, ' ');
  const texto = decodificarEntidadesHtml(semTags);

  return texto
    .split('\n')
    .map((linha) => linha.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

// "[PROJETO DE LEI Nº 1234/2025](url)" — formato de referência a um projeto
// dentro do texto já convertido por `htmlParaMarkdown`. Cobre os tipos que a
// Alerj/CMRJ têm por extenso na pauta (PL, PLC e Projeto de Resolução).
const REGEX_LINK_PROJETO_LEI =
  /\[(PROJETO DE LEI(?: COMPLEMENTAR)?|PROJETO DE RESOLU[ÇC][ÃA]O)\s+N[ºo°.]*\s*(\d{1,5}(?:-[A-Z])?)\/(\d{4})\]\(([^)\s]+)\)/gi;

/**
 * Entre todas as referências a projeto de lei linkadas no texto (ver
 * `REGEX_LINK_PROJETO_LEI`), devolve a mais próxima da posição informada —
 * em geral, o projeto a que a correspondência encontrada se refere, quando
 * o texto é a pauta inteira de um dia (Alerj/CMRJ) e não há garantia de que
 * a correspondência caiu exatamente dentro do trecho desse projeto. `null`
 * quando não há nenhuma referência no texto.
 */
function encontrarLinkProjetoMaisProximo(texto, posicao) {
  let melhor = null;
  let menorDistancia = Infinity;
  REGEX_LINK_PROJETO_LEI.lastIndex = 0;
  let correspondencia;
  while ((correspondencia = REGEX_LINK_PROJETO_LEI.exec(texto)) !== null) {
    const distancia = Math.abs(correspondencia.index - posicao);
    if (distancia < menorDistancia) {
      menorDistancia = distancia;
      melhor = {
        tipo: correspondencia[1],
        numero: correspondencia[2],
        ano: correspondencia[3],
        url: correspondencia[4],
      };
    }
  }
  return melhor;
}

// "EMENTA:" numa linha própria, seguida do texto da ementa, até o próximo
// rótulo conhecido ("Autor(es):", que sempre segue a ementa nos documentos
// de tramitação da Alerj/CMRJ — mesmo sistema legado Domino nas duas casas).
// A ementa pode vir quebrada em várias linhas; são juntadas com espaço.
const REGEX_EMENTA_DOCUMENTO = /EMENTA:\s*\n([\s\S]+?)\nAutor\(es\):/i;

/**
 * A ementa de um documento de tramitação de projeto da Alerj/CMRJ, já
 * convertido por `htmlParaMarkdown` — ver `REGEX_EMENTA_DOCUMENTO`. `null`
 * quando o documento não tem essa seção (formato não reconhecido, ou busca
 * que não achou o documento certo).
 */
function extrairEmentaDoDocumento(textoDocumento) {
  const correspondencia = REGEX_EMENTA_DOCUMENTO.exec(textoDocumento || '');
  if (!correspondencia) {
    return null;
  }
  const ementa = correspondencia[1]
    .split('\n')
    .map((linha) => linha.trim())
    .filter(Boolean)
    .join(' ');
  return ementa || null;
}

function escaparHtmlTelegram(texto) {
  return (texto || '')
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatarDataISO(data) {
  return Utilities.formatDate(data, 'America/Sao_Paulo', 'yyyy-MM-dd');
}
