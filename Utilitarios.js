/**
 * Funções utilitárias genéricas: normalização de texto, extração de trechos
 * e conversão de HTML para texto simples.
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

/**
 * Extrai um trecho de contexto ao redor da primeira ocorrência de
 * `termoNormalizado` dentro do texto original (a busca é feita de forma
 * normalizada, mas o trecho retornado preserva o texto original).
 */
function extrairTrecho(textoOriginal, termoNormalizado, raio) {
  raio = raio || 140;
  const original = (textoOriginal || '').toString();
  const normalizado = normalizarTexto(original);
  const posicao = normalizado.indexOf(termoNormalizado);
  if (posicao === -1) {
    return '';
  }
  const inicio = Math.max(0, posicao - raio);
  const fim = Math.min(original.length, posicao + termoNormalizado.length + raio);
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

function htmlParaTexto(html) {
  const semScripts = (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodificarEntidadesHtml(semScripts).replace(/\s+/g, ' ').trim();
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
