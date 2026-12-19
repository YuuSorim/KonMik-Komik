// ID: ext_mikoroku_diag
// NAME: Mikoroku DIAG
// TYPE: comic
// VERSION: 0.0.1
// COLOR: #607D8B
// ICON: https://www.google.com/s2/favicons?domain=mikoroku.com&sz=64
// REFERER: https://mikoroku.com/

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const FULL = {
  'User-Agent': UA,
  'Referer': 'https://mikoroku.com/',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Encoding': 'gzip, identity'
};
const NOENC = {
  'User-Agent': UA,
  'Referer': 'https://mikoroku.com/',
  'Accept': 'application/json, text/plain, */*'
};
const UAONLY = { 'User-Agent': UA };

function withTimeout(p, ms) {
  if (typeof setTimeout !== 'function') return p;
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error('TIMEOUT ' + Math.round(ms / 1000) + 's')); }, ms);
    p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}

async function probe(label, url, headers, ms) {
  const t0 = Date.now();
  try {
    const res = await withTimeout(fetch(url, headers ? { headers: headers } : undefined), ms);
    const tHead = Date.now() - t0;
    let ct = '', ce = '';
    try { if (res.headers && res.headers.get) { ct = res.headers.get('content-type') || ''; ce = res.headers.get('content-encoding') || ''; } } catch (e) { /* abaikan */ }
    const body = await withTimeout(res.text(), ms);
    const head = String(body).substring(0, 36).replace(/\s+/g, ' ');
    return label + ': HTTP ' + res.status + ' | ' + tHead + 'ms/' + (Date.now() - t0) + 'ms | ' + body.length + ' krk | ' + (ct ? ct.substring(0, 20) : '-') + (ce ? ' ' + ce : '') + ' | "' + head + '"';
  } catch (e) {
    return label + ': GAGAL ' + String((e && e.message) || e).substring(0, 50) + ' (' + (Date.now() - t0) + 'ms)';
  }
}

var KonmikExtension = {
  async getList(page, query, filters) {
    const CAT = 'https://mikoroku.com/api/catalog/metadata';
    const lines = await Promise.all([
      probe('A katalog+semua header', CAT, FULL, 20000),
      probe('B katalog tanpa Accept-Encoding', CAT, NOENC, 20000),
      probe('C katalog hanya User-Agent', CAT, UAONLY, 20000),
      probe('D katalog tanpa header', CAT, null, 20000),
      probe('E beranda mikoroku.com', 'https://mikoroku.com/', NOENC, 20000),
      probe('F blogger.com feed', 'https://www.blogger.com/feeds/1120964436697545850/posts/summary?max-results=1&alt=json', NOENC, 20000),
      probe('G mikodrive.my.id feed', 'https://www.mikodrive.my.id/feeds/posts/summary?max-results=1&alt=json', NOENC, 20000)
    ]);
    throw new Error('HASIL DIAGNOSTIK\n' + lines.join('\n'));
  },
  async getDetail(slug) { throw new Error('Ekstensi diagnostik: hanya untuk katalog.'); },
  async getChapterImages(endpoint) { throw new Error('Ekstensi diagnostik: hanya untuk katalog.'); }
};
