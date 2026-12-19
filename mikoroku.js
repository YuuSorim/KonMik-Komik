// ID: ext_mikoroku
// NAME: Mikoroku
// TYPE: comic
// VERSION: 1.4.1
// COLOR: #9D1018
// ICON: https://www.google.com/s2/favicons?domain=mikoroku.com&sz=64
// REFERER: https://mikoroku.com/

const SITE = 'https://mikoroku.com';
// Tiap blog punya alamat feed di blogger.com (milik Google, jarang diblokir) dan di domainnya sendiri.
const BLOGS = [
  { site: 'https://www.mikodrive.my.id', id: '1120964436697545850' },
  { site: 'https://www.yomidays.my.id', id: '2440163639773834653' }
];
const REQ_TIMEOUT = 25000;       // batas waktu satu permintaan (ms); sengaja longgar untuk sinyal lambat
const DETAIL_DEADLINE = 75000;   // batas waktu total pencarian chapter (ms)
const CATALOG_TIMEOUT = 60000;   // katalog besar (±220 KB), diberi waktu lebih lama dan satu kali coba ulang
const PAGE_SIZE = 24;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': SITE + '/',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Encoding': 'gzip, identity'
};

// Firestore milik Mikoroku: chapter komik "github/firestore" disimpan di manga/<slug>/chapters.
// Kunci di bawah adalah kunci web publik yang memang tertanam di kode situs Mikoroku.
const FS_BASE = 'https://firestore.googleapis.com/v1/projects/mikoroku/databases/(default)/documents';
const FS_KEY = 'AIzaSyAi8z8oGGNJSNe87UVWh3FagJZSy_uhuoI';
const FS_LIST_TTL = 5 * 60 * 1000; // simpan daftar chapter 5 menit supaya hemat kuota baca

// Judul bertag konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED_TAGS = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;

let _catalog = null;
let _catalogAt = 0;
let _fsImages = {}; // endpoint "fs:..." -> daftar gambar
let _fsList = {};   // slug -> { at, chapters }

// Membatasi waktu tunggu supaya permintaan yang menggantung tidak membuat aplikasi loading terus
function withTimeout(p, ms, label) {
  if (typeof setTimeout !== 'function') return p;
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error('timeout ' + Math.round(ms / 1000) + ' dtk' + (label ? ' (' + label + ')' : ''))); }, ms);
    p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}

async function fetchT(url, opts, ms) {
  return await withTimeout(fetch(url, opts || { headers: HEADERS }), ms || REQ_TIMEOUT, 'sambung');
}

async function getText(url, ms) {
  const res = await fetchT(url, { headers: HEADERS }, ms);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await withTimeout(res.text(), ms || REQ_TIMEOUT, 'baca');
}

function parseJson(text, url) {
  let t = (text || '').replace(/^\s*\/\/[^\n]*\n/, '').trim();
  const jsonp = t.match(/^[\w$.]+\(([\s\S]*)\);?$/);
  if (jsonp) t = jsonp[1]; // buang pembungkus JSONP
  try {
    return JSON.parse(t);
  } catch (err) {
    throw new Error('JSON ditolak (' + t.length + ' karakter, awal: ' + t.substring(0, 50).replace(/\s+/g, ' ') + ')');
  }
}

// Membaca katalog dengan toleran: kalau JSON utuh gagal dibaca, setiap komik dibaca sendiri-sendiri.
function cleanJson(t) {
  return t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/:\s*(NaN|-?Infinity|undefined)(?=\s*[,}\]])/g, ':null');
}

// Memperbaiki objek JSON yang tanda kutip di dalam teksnya sudah tidak ber-escape
function repairQuotes(t) {
  let out = '';
  let inStr = false;
  const n = t.length;
  for (let i = 0; i < n; i++) {
    const c = t.charAt(i);
    if (!inStr) {
      out += c;
      if (c === '"') inStr = true;
      continue;
    }
    if (c === '"') {
      let k = i + 1;
      while (k < n && /\s/.test(t.charAt(k))) k++;
      const nx = t.charAt(k);
      let closing = false;
      if (nx === ':' || nx === '}' || nx === ']' || k >= n) closing = true;
      else if (nx === ',') {
        let q = k + 1;
        while (q < n && /\s/.test(t.charAt(q))) q++;
        const after = t.charAt(q);
        closing = after === '"' || after === '{' || after === '[' || /[-\d]/.test(after) || t.substr(q, 4) === 'true' || t.substr(q, 5) === 'false' || t.substr(q, 4) === 'null';
      }
      if (closing) { out += '"'; inStr = false; } else out += '\\"';
      continue;
    }
    if (c === '\\') { out += '\\\\'; continue; }
    if (c === '\n') { out += '\\n'; continue; }
    if (c === '\r') continue;
    if (c === '\t') { out += ' '; continue; }
    out += c;
  }
  return out;
}

function splitObjects(t, from) {
  const out = [];
  let depth = 0, inStr = false, esc = false, start = -1;
  for (let i = from; i < t.length; i++) {
    const c = t.charAt(i);
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}') {
      depth--;
      if (depth === 0 && start >= 0) { out.push(t.substring(start, i + 1)); start = -1; }
      if (depth < 0) break;
    } else if (c === ']' && depth === 0) break;
  }
  return out;
}

function parseCatalog(text, url) {
  const t = (text || '').replace(/^\uFEFF/, '').trim();
  try { return JSON.parse(t); } catch (e1) { /* lanjut */ }
  try { return JSON.parse(cleanJson(t)); } catch (e2) { /* lanjut */ }

  const m = t.match(/"manga"\s*:\s*\[/);
  if (!m) throw new Error('Respons bukan JSON valid (' + url + ', ' + t.length + ' karakter). Awal isi: ' + t.substring(0, 120));
  const parts = splitObjects(t, m.index + m[0].length);
  const manga = [];
  let bad = 0, firstErr = '';
  for (const part of parts) {
    try {
      manga.push(JSON.parse(part));
    } catch (e3) {
      try {
        manga.push(JSON.parse(cleanJson(part)));
      } catch (e4) {
        try {
          manga.push(JSON.parse(repairQuotes(part)));
        } catch (e5) {
          bad++;
          if (!firstErr) firstErr = String(e5) + ' :: ' + part.substring(0, 160);
        }
      }
    }
  }
  if (!manga.length) throw new Error('Semua data komik gagal dibaca (' + parts.length + ' item). Contoh: ' + firstErr);
  return { manga: manga, skipped: bad };
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function isBlocked(m) {
  const pools = [m.genres, m.tags, m.femaleTags, m.maleTags];
  for (const p of pools) {
    if (Array.isArray(p)) {
      for (const t of p) if (BLOCKED_TAGS.test(String(t))) return true;
    }
  }
  return false;
}

// Mencari daftar komik di dalam respons katalog (bentuknya bisa array atau objek)
function extractItems(json) {
  if (!json) return [];
  if (Array.isArray(json)) return json.filter((x) => x && typeof x === 'object' && (x.slug || x.id));
  if (typeof json === 'object') {
    for (const k of ['manga', 'data', 'items', 'catalog', 'mangas', 'results']) {
      if (json[k] !== undefined) {
        const r = extractItems(json[k]);
        if (r.length) return r;
      }
    }
    const vals = Object.keys(json).map((k) => json[k]);
    const objs = vals.filter((v) => v && typeof v === 'object' && !Array.isArray(v) && (v.title || v.slug));
    if (objs.length) {
      return objs.map((v, i) => {
        if (!v.slug) v.slug = Object.keys(json)[i];
        return v;
      });
    }
  }
  return [];
}

async function loadCatalog() {
  const now = Date.now();
  if (_catalog && now - _catalogAt < 60000) return _catalog;
  let raw;
  try {
    raw = await getText(SITE + '/api/catalog/metadata', CATALOG_TIMEOUT);
  } catch (firstErr) {
    try {
      raw = await getText(SITE + '/api/catalog/metadata', CATALOG_TIMEOUT); // coba ulang sekali
    } catch (secondErr) {
      throw new Error('Tidak bisa terhubung ke mikoroku.com (' + String((secondErr && secondErr.message) || secondErr).substring(0, 50) + '). Periksa koneksi internet atau coba jaringan lain.');
    }
  }
  const json = parseCatalog(raw, SITE + '/api/catalog/metadata');
  const seen = {};
  const list = [];
  for (const m of extractItems(json)) {
    const slug = m.slug || m.id;
    if (!slug || seen[slug] || m.isDraft || !m.title) continue;
    if (isBlocked(m) || (m.metadata && isBlocked(m.metadata))) continue;
    seen[slug] = true;
    list.push(m);
  }
  _catalog = list;
  _catalogAt = now;
  return list;
}

function coverOf(m) {
  if (m.cover) return m.cover;
  if (Array.isArray(m.covers) && m.covers.length) return m.covers[0];
  return '';
}

function ts(m) {
  return Number(m.latestUpdate || m.updatedAt || m.metadataUpdatedAt || 0);
}

function fmtDate(iso) {
  return iso ? String(iso).substring(0, 10) : '-';
}

function shortTitle(title, titleRe) {
  const m = String(title).match(/(chapter\s*\d+(?:\.\d+)?.*)$/i);
  if (m) return m[1].trim();
  return String(title).replace(titleRe, '').trim() || title;
}

function chapterNumber(title) {
  const m = String(title).match(/chapter\s*([\d]+(?:\.\d+)?)/i) || String(title).match(/([\d]+(?:\.\d+)?)\s*$/);
  return m ? parseFloat(m[1]) : -1;
}

// ---- Pembaca feed Blogger yang toleran (tidak bergantung pada JSON.parse) ----
// Mengembalikan escape JSON ke bentuk aslinya (aman dijalankan pada teks yang sudah "terbuka")
function unescapeLoose(t) {
  return String(t)
    .replace(/\\u([0-9a-fA-F]{4})/g, (x, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(["\/])/g, '$1')
    .replace(/\\n/g, '\n');
}

// Pembaca feed yang tidak bergantung pada JSON: memotong teks per postingan lewat penanda ID Blogger.
// Tetap bekerja walaupun aplikasi sudah membuka escape \" sehingga JSON menjadi tidak valid.
function parseFeedLoose(text) {
  const marks = [];
  const idRe = /tag:blogger\.com,1999:blog-\d+\.post-\d+/g;
  let im;
  while ((im = idRe.exec(text)) !== null) marks.push(im.index);
  const entries = [];
  for (let k = 0; k < marks.length; k++) {
    const seg = text.substring(marks[k], k + 1 < marks.length ? marks[k + 1] : text.length);
    const tm = seg.match(/"title"\s*:\s*\{[^{}]*?"\$t"\s*:\s*"([^"]*)"/);
    const pm = seg.match(/"published"\s*:\s*\{\s*"\$t"\s*:\s*"([^"]*)"/);
    const cats = [];
    const cre = /"term"\s*:\s*"([^"]*)"/g;
    let cm;
    while ((cm = cre.exec(seg)) !== null) cats.push({ term: unescapeLoose(cm[1]) });
    let href = '';
    const lre = seg.match(/\{[^{}]*"rel"\s*:\s*"alternate"[^{}]*\}/);
    if (lre) {
      const hm = lre[0].match(/"href"\s*:\s*"([^"]+)"/);
      if (hm) href = unescapeLoose(hm[1]);
    }
    if (!tm && !href) continue;
    entries.push({
      title: { $t: tm ? unescapeLoose(tm[1]) : '' },
      published: { $t: pm ? pm[1] : '' },
      category: cats,
      link: [{ rel: 'alternate', href: href }],
      content: { $t: unescapeLoose(seg) } // teks mentah satu postingan; gambar dibaca dari tag <img> di dalamnya
    });
  }
  return entries;
}

// Mengambil entri feed Blogger dengan satu permintaan. JSON biasa dulu, lalu pembaca toleran.
async function feedEntries(urlNoAlt) {
  const sep = urlNoAlt.indexOf('?') >= 0 ? '&' : '?';
  const text = await getText(urlNoAlt + sep + 'alt=json');
  let json = null;
  try { json = parseJson(text, urlNoAlt); } catch (e) { json = null; }
  if (json) {
    if (json.feed && json.feed.entry) return json.feed.entry;
    if (json.entry) return Array.isArray(json.entry) ? json.entry : [json.entry];
    return [];
  }
  const loose = parseFeedLoose(text);
  if (loose.length) return loose;
  throw new Error('respons aneh len=' + text.length + ' awal=' + text.substring(0, 30).replace(/\s+/g, ' '));
}

function blogHost(blog) {
  return blog.site.replace(/^https?:\/\/(www\.)?/, '');
}

// Alamat feed blog: blogger.com dulu, lalu domain sendiri (dipakai bila yang pertama error)
function feedBases(blog, kind) {
  return ['https://www.blogger.com/feeds/' + blog.id + '/posts/' + kind, blog.site + '/feeds/posts/' + kind];
}

// Mencoba tiap alamat feed sampai ada yang menjawab; kosong (tanpa error) dianggap jawaban sah
async function feedAny(blog, kind, tail) {
  let lastErr = '';
  for (const base of feedBases(blog, kind)) {
    try {
      return await feedEntries(base + tail);
    } catch (e) {
      lastErr = String((e && e.message) || e).substring(0, 60);
    }
  }
  throw new Error(lastErr);
}

// Untuk daftar chapter: feed ringkas (kecil dan cepat) dulu, feed lengkap bila kosong
async function listFeed(blog, tail) {
  let lastErr = '';
  let ok = false;
  for (const kind of ['summary', 'default']) {
    try {
      const list = await feedAny(blog, kind, tail);
      ok = true;
      if (list.length) return list;
    } catch (e) {
      lastErr = String((e && e.message) || e).substring(0, 60);
    }
  }
  if (!ok) throw new Error(lastErr);
  return [];
}

function entryUrl(e) {
  const links = e.link || [];
  for (const l of links) if (l.rel === 'alternate') return l.href;
  return '';
}

function entryMatchesSeries(e, candidates) {
  const cats = (e.category || []).map((c) => norm(c.term));
  const t = norm(e.title && e.title.$t);
  for (const c of candidates) {
    if (!c) continue;
    if (cats.indexOf(c) >= 0) return true;
    if (t.indexOf(c) >= 0) return true;
  }
  return false;
}

function htmlToText(h) {
  return String(h || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (x, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}


function latinNames(m) {
  const names = [String(m.title).trim()];
  String(m.altTitle || '').split(';').forEach((x) => {
    const n = x.trim();
    if (n && /[a-z]/i.test(n) && names.indexOf(n) < 0) names.push(n);
  });
  return names.slice(0, 3);
}

// Mencari chapter di semua blog sekaligus (paralel): label dulu, lalu pencarian teks
async function findChapterEntries(m) {
  const names = latinNames(m);
  const slugText = String(m.slug || m.id || '').replace(/-/g, ' ').trim();
  if (slugText && names.map(norm).indexOf(norm(slugText)) < 0) names.push(slugText); // ejaan di alamat komik
  const cands = names.map(norm);
  const log = [];

  const labelJob = async function (blog, name) {
    const host = blogHost(blog);
    try {
      let list = await listFeed(blog, '/-/' + encodeURIComponent(name) + '?max-results=500');
      const onlyCh = list.filter((e) => (e.category || []).some((c) => norm(c.term) === 'chapter'));
      if (onlyCh.length) list = onlyCh;
      log.push(host + ' label "' + name.substring(0, 24) + '": ' + list.length);
      return list.length ? { entries: list, blog: blog.site, log: log } : null;
    } catch (err) {
      log.push(host + ' label gagal: ' + String(err.message || err).substring(0, 70));
      return null;
    }
  };
  const searchJob = async function (blog, name) {
    const host = blogHost(blog);
    try {
      const all = await listFeed(blog, '?max-results=150&q=' + encodeURIComponent(name));
      const found = all.filter((e) => entryMatchesSeries(e, cands));
      log.push(host + ' cari "' + name.substring(0, 24) + '": ' + found.length + '/' + all.length);
      return found.length ? { entries: found, blog: blog.site, log: log } : null;
    } catch (err) {
      log.push(host + ' cari gagal: ' + String(err.message || err).substring(0, 70));
      return null;
    }
  };

  const run = async function () {
    for (const job of [labelJob, searchJob]) {
      const tasks = [];
      for (const blog of BLOGS) for (const name of names) tasks.push(job(blog, name));
      const res = await Promise.all(tasks);
      const hit = res.find((r) => r);
      if (hit) return hit;
    }
    return { entries: [], blog: '', log: log };
  };

  try {
    return await withTimeout(run(), DETAIL_DEADLINE, 'cari chapter');
  } catch (err) {
    log.push('gagal: ' + String((err && err.message) || err).substring(0, 70));
    return { entries: [], blog: '', log: log };
  }
}

const IMG_HOST = /(blogger\.googleusercontent\.com|googleusercontent\.com|bp\.blogspot\.com|ibb\.co|imgur\.com|postimg\.cc|catbox\.moe|githubusercontent\.com)/i;
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i;

function decodeEntities(h) {
  return String(h)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
}

function uniqueUrls(list) {
  const out = [];
  const seen = {};
  for (const raw of list) {
    const u = String(raw).replace(/&amp;/g, '&').trim();
    if (u.indexOf('http') !== 0 || seen[u]) continue;
    if (/(blank\.gif|spacer|pixel|favicon|\/s16\/|\/s32\/|\/s64\/)/i.test(u)) continue;
    seen[u] = true;
    out.push(u);
  }
  return out;
}

// Mengambil URL gambar dari isi postingan: tag <img> dulu, lalu cara cadangan
function extractImages(content) {
  let html = String(content || '');
  if (html.indexOf('<') < 0 && html.indexOf('&lt;') >= 0) html = decodeEntities(html);

  // 1) tag <img> (src, data-src, data-original, dll.)
  const found = [];
  const tagRe = /<img\b[^>]*>/gi;
  let t;
  while ((t = tagRe.exec(html)) !== null) {
    const tag = t[0];
    const m = tag.match(/\b(?:data-src|data-original|data-lazy-src|src)\s*=\s*["']?(https?:[^"'\s>]+)/i);
    if (m) found.push(m[1]);
  }
  let imgs = uniqueUrls(found);
  if (imgs.length) return imgs;

  // 2) link <a href> yang mengarah ke gambar
  const links = [];
  const aRe = /\bhref\s*=\s*["'](https?:[^"']+)["']/gi;
  let a;
  while ((a = aRe.exec(html)) !== null) {
    if (IMG_EXT.test(a[1]) || IMG_HOST.test(a[1])) links.push(a[1]);
  }
  imgs = uniqueUrls(links);
  if (imgs.length) return imgs;

  // 3) URL gambar polos di dalam teks
  const plain = [];
  const pRe = /https?:\/\/[^\s"'<>\\]+/gi;
  let p;
  while ((p = pRe.exec(html)) !== null) {
    if (IMG_EXT.test(p[0]) || IMG_HOST.test(p[0])) plain.push(p[0]);
  }
  return uniqueUrls(plain);
}

// ---- Chapter dari Firestore (REST). Dibaca dengan regex, tanpa JSON.parse ----
function fsError(reason, msg) {
  const e = new Error(msg);
  e.fsReason = reason;
  return e;
}

async function fsFetch(path) {
  const url = FS_BASE + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'key=' + FS_KEY;
  const res = await fetchT(url, { headers: HEADERS }, REQ_TIMEOUT);
  if (res.status === 429) throw fsError('quota', 'Kuota baca Firestore habis (HTTP 429)');
  if (res.status === 401 || res.status === 403) throw fsError('denied', 'Akses Firestore ditolak (HTTP ' + res.status + ')');
  if (!res.ok) throw fsError('http', 'Firestore HTTP ' + res.status);
  return await withTimeout(res.text(), REQ_TIMEOUT, 'baca');
}

function fsStr(seg, name) {
  const m = seg.match(new RegExp('"' + name + '"\\s*:\\s*\\{\\s*"stringValue"\\s*:\\s*"([^"]*)"'));
  return m ? unescapeLoose(m[1]).trim() : '';
}

function fsNum(seg, name) {
  const m = seg.match(new RegExp('"' + name + '"\\s*:\\s*\\{\\s*"(?:integerValue|doubleValue)"\\s*:\\s*"?(-?[\\d.]+)"?'));
  return m ? m[1] : '';
}

function fsTime(seg, name) {
  const m = seg.match(new RegExp('"' + name + '"\\s*:\\s*\\{\\s*"(?:timestampValue|stringValue)"\\s*:\\s*"([^"]*)"'));
  return m ? m[1] : '';
}

// URL gambar dari field berbentuk array (arrayValue) atau satu string berisi beberapa URL
function fsUrls(seg, name) {
  const out = [];
  const at = seg.search(new RegExp('"' + name + '"\\s*:\\s*\\{'));
  if (at < 0) return out;
  const rest = seg.substring(at);
  const open = rest.indexOf('[');
  const strAt = rest.search(/"stringValue"/);
  const re = /"stringValue"\s*:\s*"([^"]+)"/g;
  let m;
  if (open >= 0 && (strAt < 0 || open < strAt)) {
    const close = rest.indexOf(']', open);
    const region = rest.substring(open, close > open ? close : rest.length);
    while ((m = re.exec(region)) !== null) {
      unescapeLoose(m[1]).split(/[\s,]+/).forEach((u) => { if (u.indexOf('http') === 0) out.push(u); });
    }
  } else {
    m = re.exec(rest.substring(0, 4000));
    if (m) unescapeLoose(m[1]).split(/[\s,]+/).forEach((u) => { if (u.indexOf('http') === 0) out.push(u); });
  }
  return out;
}

// Memecah respons Firestore (daftar dokumen atau satu dokumen) menjadi chapter
function parseFsChapters(text) {
  const marks = [];
  const re = /"name"\s*:\s*"[^"]*?\/documents\/manga\/([^"\/]+)\/chapters\/([^"\/]+)"/g;
  let m;
  while ((m = re.exec(text)) !== null) marks.push({ at: m.index, slug: m[1], id: m[2] });
  const out = [];
  for (let k = 0; k < marks.length; k++) {
    const seg = text.substring(marks[k].at, k + 1 < marks.length ? marks[k + 1].at : text.length);
    const id = marks[k].id;
    const num = fsStr(seg, 'num') || fsNum(seg, 'num') || fsStr(seg, 'number') || fsNum(seg, 'number') || fsStr(seg, 'chapter');
    let title = fsStr(seg, 'title') || fsStr(seg, 'label');
    if (!title) title = 'Chapter ' + (num || id);
    let n = parseFloat(num);
    if (isNaN(n)) n = chapterNumber(title);
    if (n < 0) { const idn = parseFloat(id); if (!isNaN(idn)) n = idn; }
    const created = fsTime(seg, 'createdAt') || fsTime(seg, 'date') || ((seg.match(/"createTime"\s*:\s*"([^"]*)"/) || [])[1] || '');
    const images = uniqueUrls(fsUrls(seg, 'images').concat(fsUrls(seg, 'pages')));
    out.push({ slug: marks[k].slug, id: id, title: title, n: n, date: created, images: images });
  }
  return out;
}

// Membaca semua chapter komik dari Firestore (dengan cache 5 menit agar hemat kuota)
async function fsChapters(m) {
  const slugs = [String(m.slug || m.id)];
  if (m.githubSlug && slugs.indexOf(String(m.githubSlug)) < 0) slugs.push(String(m.githubSlug));
  let lastErr = null;
  for (const slug of slugs) {
    const cached = _fsList[slug];
    if (cached && Date.now() - cached.at < FS_LIST_TTL) return cached.chapters;
    try {
      let items = [];
      let token = '';
      for (let page = 0; page < 6; page++) {
        const text = await fsFetch('/manga/' + encodeURIComponent(slug) + '/chapters?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
        items = items.concat(parseFsChapters(text));
        const nt = text.match(/"nextPageToken"\s*:\s*"([^"]+)"/);
        if (!nt) break;
        token = nt[1];
      }
      if (!items.length) continue;
      items.sort((a, b) => b.n - a.n); // terbaru di atas
      const chapters = items.map((c) => {
        const endpoint = 'fs:' + slug + '/' + c.id;
        _fsImages[endpoint] = c.images;
        return { id: endpoint, title: c.title, endpoint: endpoint, date: fmtDate(c.date) };
      });
      _fsList[slug] = { at: Date.now(), chapters: chapters };
      return chapters;
    } catch (err) {
      lastErr = err;
      if (err && (err.fsReason === 'quota' || err.fsReason === 'denied')) throw err;
    }
  }
  if (lastErr) throw lastErr;
  return [];
}

// Mengubah hasil pencarian Blogger menjadi daftar chapter
function bloggerChapters(found, m) {
  const titleRe = new RegExp('^' + String(m.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i');
  const seen = {};
  const chapters = [];
  for (const e of found.entries) {
    const title = (e.title && e.title.$t) || 'Chapter';
    const url = entryUrl(e);
    if (!url || seen[url]) continue;
    seen[url] = true;
    const endpoint = url + '#' + encodeURIComponent(title) + '@' + encodeURIComponent(found.blog);
    chapters.push({
      id: endpoint,
      title: shortTitle(title, titleRe),
      endpoint: endpoint,
      date: fmtDate(e.published && e.published.$t),
      _n: chapterNumber(title)
    });
  }
  chapters.sort((a, b) => b._n - a._n); // terbaru di atas
  chapters.forEach((c) => { delete c._n; });
  return chapters;
}

const EMPTY_MESSAGES = {
  quota: 'Kuota baca sumber Mikoroku (Firestore) sedang habis. Coba lagi nanti (kuota harian biasanya reset sekitar tengah hari WIB).',
  denied: 'Akses ke sumber chapter Mikoroku ditolak. Sumber mungkin mengubah aturan aksesnya.',
  http: 'Sumber chapter Mikoroku sedang bermasalah. Coba lagi nanti.',
  none: 'Komik ini belum memiliki chapter di sumber Mikoroku. Coba lagi nanti.'
};

var KonmikExtension = {
  async getList(page, query, filters) {
    page = page || 1;
    const sort = filters && filters.sort ? filters.sort : 'latest';
    let items = await loadCatalog();

    const q = (query || '').trim().toLowerCase();
    if (q) {
      items = items.filter((m) =>
        String(m.title).toLowerCase().indexOf(q) >= 0 ||
        String(m.altTitle || '').toLowerCase().indexOf(q) >= 0
      );
    }

    items = items.slice();
    if (sort === 'popular') {
      items.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    } else {
      items.sort((a, b) => ts(b) - ts(a));
    }

    const start = (page - 1) * PAGE_SIZE;
    const slice = items.slice(start, start + PAGE_SIZE);
    return {
      manga_list: slice.map((m) => ({
        id: m.slug || m.id,
        title: String(m.title).trim(),
        cover_url: coverOf(m),
        latest_chapter: m.lastChapter ? 'Ch. ' + m.lastChapter : '',
        rating: m.rating ? String(m.rating) : '-',
        views: '-'
      }))
    };
  },

  async getDetail(slug) {
    const catalog = await loadCatalog();
    const m = catalog.find((x) => (x.slug || x.id) === slug || x.githubSlug === slug);
    if (!m) throw new Error('Komik tidak ditemukan atau disembunyikan');

    const hasChapters = Number(m.chapterCount) > 0 || m.source === 'firestore';
    const fsFirst = m.source === 'firestore';
    let chapters = [];
    let reason = 'none';
    let fsNote = '';
    let blogLog = [];

    // Komik berstatus "firestore" langsung dibaca dari Firestore; lainnya Blogger dulu (tanpa kuota)
    if (!fsFirst) { const f1 = await findChapterEntries(m); blogLog = f1.log; chapters = bloggerChapters(f1, m); }
    if (!chapters.length && hasChapters) {
      try {
        chapters = await fsChapters(m);
      } catch (err) {
        reason = (err && err.fsReason) || 'http';
        fsNote = String((err && err.message) || err).substring(0, 70);
      }
    }
    if (!chapters.length && fsFirst) { const f2 = await findChapterEntries(m); blogLog = f2.log; chapters = bloggerChapters(f2, m); }

    const description = htmlToText(m.desc) || 'Tidak ada deskripsi.';
    if (!chapters.length && Number(m.chapterCount) > 0) {
      const ep = 'kosong:' + reason + ':' + encodeURIComponent(String(m.slug || m.id));
      const label = reason === 'quota' ? 'Sumber sedang penuh (kuota habis), coba lagi nanti' : 'Belum ada chapter di sumber';
      const problems = blogLog.filter((l) => /gagal|timeout/i.test(l));
      if (fsNote) problems.push('firestore: ' + fsNote);
      problems.slice(0, 6).forEach((line, k) => chapters.push({ id: ep + '#' + k, title: 'LOG: ' + line, endpoint: ep, date: '-' }));
      chapters.push({ id: ep, title: label, endpoint: ep, date: '-' });
    }

    const genres = Array.isArray(m.genres) ? m.genres.slice() : [];
    return {
      title: String(m.title).trim(),
      cover_url: coverOf(m),
      description: description,
      author: m.author || '-',
      artist: m.artist || m.author || '-',
      rating: m.rating ? String(m.rating) : '-',
      views: '-',
      genres: genres.length ? genres : ['Komik'],
      chapters: chapters
    };
  },

  async getChapterImages(endpoint) {
    if (endpoint.indexOf('kosong:') === 0) {
      const reason = endpoint.split(':')[1] || 'none';
      throw new Error(EMPTY_MESSAGES[reason] || EMPTY_MESSAGES.none);
    }

    // Chapter dari Firestore: fs:<slug>/<idDokumen>
    if (endpoint.indexOf('fs:') === 0) {
      const cached = _fsImages[endpoint];
      if (cached && cached.length) return cached;
      const rest = endpoint.substring(3);
      const cut = rest.indexOf('/');
      const fsSlug = rest.substring(0, cut);
      const docId = rest.substring(cut + 1);
      let text;
      try {
        text = await fsFetch('/manga/' + encodeURIComponent(fsSlug) + '/chapters/' + encodeURIComponent(docId));
      } catch (err) {
        throw new Error(EMPTY_MESSAGES[(err && err.fsReason) || 'http'] || EMPTY_MESSAGES.http);
      }
      const docs = parseFsChapters(text);
      const imgs = docs.length ? docs[0].images : [];
      if (!imgs.length) throw new Error('Chapter ini belum memiliki gambar di sumber Mikoroku.');
      _fsImages[endpoint] = imgs;
      return imgs;
    }

    // endpoint Blogger: <urlPost>#<judulChapter>@<blogYangDipakai>
    const at = endpoint.lastIndexOf('@');
    const hash = endpoint.indexOf('#');
    const postUrl = endpoint.substring(0, hash >= 0 ? hash : endpoint.length);
    const title = hash >= 0 ? decodeURIComponent(endpoint.substring(hash + 1, at > hash ? at : endpoint.length)) : '';
    const blogUsed = at > hash ? decodeURIComponent(endpoint.substring(at + 1)) : '';

    const blogs = BLOGS.filter((b) => b.site === blogUsed).concat(BLOGS.filter((b) => b.site !== blogUsed));
    const path = postUrl.replace(/^https?:\/\/[^/]+/i, '');
    const sameChapter = function (e) {
      return entryUrl(e) === postUrl || norm(e.title && e.title.$t) === norm(title);
    };

    // Kumpulkan kandidat postingan (bisa ada judul ganda), lalu pilih yang gambarnya terbanyak
    let best = [];
    const notes = [];
    for (const blog of blogs) {
      const host = blogHost(blog);
      const cands = [];
      try {
        (await feedAny(blog, 'default', '?path=' + encodeURIComponent(path))).forEach((e) => { if (sameChapter(e)) cands.push(e); });
      } catch (err) {
        notes.push(host + ' path: ' + String((err && err.message) || err).substring(0, 45));
      }
      if (!cands.length) {
        try {
          (await feedAny(blog, 'default', '?max-results=150&q=' + encodeURIComponent(title))).forEach((e) => { if (sameChapter(e)) cands.push(e); });
        } catch (err) {
          notes.push(host + ' cari: ' + String((err && err.message) || err).substring(0, 45));
        }
      }
      if (!cands.length) notes.push(host + ' 0 postingan');

      for (const e of cands) {
        const content = (e.content && e.content.$t) || '';
        const imgs = extractImages(content);
        notes.push(host + ' ' + content.length + ' krk/' + imgs.length + ' gbr');
        if (imgs.length > best.length) best = imgs;
      }
      if (best.length) return best;
    }

    throw new Error('Gambar chapter "' + title + '" belum tersedia di sumber. (' + (notes.join(' | ') || 'postingan tidak ditemukan') + ')');
  }
};
