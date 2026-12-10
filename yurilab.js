// ID: ext_yurilab
// NAME: YuriLab (ID)
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #E91E63
// ICON: https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png
// REFERER: https://yurilab.top/

const SITE = 'https://yurilab.top';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': SITE + '/',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

// Komik bertag konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED_TAGS = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;

// ---------- utilitas teks ----------
async function fetchHtml(url, opts) {
  const res = await fetch(url, opts || { headers: HEADERS });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' saat memuat ' + url);
  return await res.text();
}

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function cleanText(s) {
  if (!s) return '';
  return decodeEntities(String(s).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function getAttr(tag, name) {
  const m = tag.match(new RegExp('(?:^|\\s)' + name + '\\s*=\\s*["\']([^"\']*)["\']', 'i'));
  return m ? m[1] : '';
}

function imgFromTag(tag) {
  const names = ['data-lazy-src', 'data-src', 'data-original', 'src'];
  for (const n of names) {
    const v = getAttr(tag, n);
    if (v && v.indexOf('data:') !== 0) return decodeEntities(v).trim();
  }
  return '';
}

function absUrl(u) {
  if (!u) return '';
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.charAt(0) === '/') return SITE + u;
  return u;
}

function seriesUrl(idOrSlug) {
  if (/^https?:\/\//i.test(idOrSlug)) return idOrSlug.replace(/\/*$/, '/');
  return SITE + '/series/' + String(idOrSlug).replace(/^\/+|\/+$/g, '') + '/';
}

// ---------- kripto murni JS (MD5 + AES-256-CBC) untuk membuka gambar chapter ----------
const MD5_K = [-680876936,-389564586,606105819,-1044525330,-176418897,1200080426,-1473231341,-45705983,1770035416,-1958414417,-42063,-1990404162,1804603682,-40341101,-1502002290,1236535329,-165796510,-1069501632,643717713,-373897302,-701558691,38016083,-660478335,-405537848,568446438,-1019803690,-187363961,1163531501,-1444681467,-51403784,1735328473,-1926607734,-378558,-2022574463,1839030562,-35309556,-1530992060,1272893353,-155497632,-1094730640,681279174,-358537222,-722521979,76029189,-640364487,-421815835,530742520,-995338651,-198630844,1126891415,-1416354905,-57434055,1700485571,-1894986606,-1051523,-2054922799,1873313359,-30611744,-1560198380,1309151649,-145523070,-1120210379,718787259,-343485551];
const MD5_S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
const SBOX = [99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = [82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125];

function md5(bytes) {
  const n = bytes.length;
  const blocks = ((n + 8) >> 6) + 1;
  const m = [];
  for (let i = 0; i < blocks * 16; i++) m.push(0);
  for (let i = 0; i < n; i++) m[i >> 2] |= bytes[i] << ((i % 4) * 8);
  m[n >> 2] |= 0x80 << ((n % 4) * 8);
  m[blocks * 16 - 2] = (n * 8) | 0;
  m[blocks * 16 - 1] = Math.floor((n * 8) / 4294967296);
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  for (let blk = 0; blk < blocks; blk++) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + MD5_K[i] + m[blk * 16 + g]) | 0;
      A = D; D = C; C = B;
      B = (B + ((F << MD5_S[i]) | (F >>> (32 - MD5_S[i])))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const out = [];
  [a0, b0, c0, d0].forEach(function (v) {
    for (let k = 0; k < 4; k++) out.push((v >>> (8 * k)) & 255);
  });
  return out;
}

function strToBytes(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c < 128) out.push(c);
    else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
    else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
  }
  return out;
}

function bytesToStr(b) {
  let s = '';
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c < 128) s += String.fromCharCode(c);
    else if (c >= 192 && c < 224) { s += String.fromCharCode(((c & 31) << 6) | (b[i + 1] & 63)); i += 1; }
    else if (c >= 224 && c < 240) { s += String.fromCharCode(((c & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63)); i += 2; }
    else if (c >= 240) { i += 3; }
  }
  return s;
}

function hexToBytes(h) {
  const out = [];
  for (let i = 0; i + 1 < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
  return out;
}

function base64ToBytes(s) {
  const tbl = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(s).replace(/[^A-Za-z0-9+\/]/g, '');
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < clean.length; i++) {
    buf = (buf << 6) | tbl.indexOf(clean.charAt(i));
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); buf &= (1 << bits) - 1; }
  }
  return out;
}

function gmul(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 255;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p;
}

const MUL9 = [], MUL11 = [], MUL13 = [], MUL14 = [];
for (let i = 0; i < 256; i++) { MUL9.push(gmul(i, 9)); MUL11.push(gmul(i, 11)); MUL13.push(gmul(i, 13)); MUL14.push(gmul(i, 14)); }

function aesExpandKey(key) { // kunci 32 byte -> 15 kunci putaran (masing-masing 16 byte)
  const Nk = 8, Nr = 14;
  const w = [];
  for (let i = 0; i < Nk; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
  let rcon = 1;
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = w[i - 1].slice();
    if (i % Nk === 0) {
      t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
      rcon = ((rcon << 1) ^ ((rcon & 0x80) ? 0x1b : 0)) & 255;
    } else if (i % Nk === 4) {
      t = [SBOX[t[0]], SBOX[t[1]], SBOX[t[2]], SBOX[t[3]]];
    }
    const prev = w[i - Nk];
    w.push([prev[0] ^ t[0], prev[1] ^ t[1], prev[2] ^ t[2], prev[3] ^ t[3]]);
  }
  const rks = [];
  for (let r = 0; r <= Nr; r++) rks.push(w[4 * r].concat(w[4 * r + 1], w[4 * r + 2], w[4 * r + 3]));
  return rks;
}

function aesDecryptBlock(block, rks) {
  let s = block.slice();
  const Nr = 14;
  const addKey = function (k) { for (let i = 0; i < 16; i++) s[i] ^= k[i]; };
  const invShiftSub = function () {
    const t = new Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) t[r + 4 * c] = INV_SBOX[s[r + 4 * ((c - r + 4) % 4)]];
    s = t;
  };
  const invMix = function () {
    for (let c = 0; c < 4; c++) {
      const a0 = s[4 * c], a1 = s[4 * c + 1], a2 = s[4 * c + 2], a3 = s[4 * c + 3];
      s[4 * c] = MUL14[a0] ^ MUL11[a1] ^ MUL13[a2] ^ MUL9[a3];
      s[4 * c + 1] = MUL9[a0] ^ MUL14[a1] ^ MUL11[a2] ^ MUL13[a3];
      s[4 * c + 2] = MUL13[a0] ^ MUL9[a1] ^ MUL14[a2] ^ MUL11[a3];
      s[4 * c + 3] = MUL11[a0] ^ MUL13[a1] ^ MUL9[a2] ^ MUL14[a3];
    }
  };
  addKey(rks[Nr]);
  for (let r = Nr - 1; r >= 1; r--) { invShiftSub(); addKey(rks[r]); invMix(); }
  invShiftSub();
  addKey(rks[0]);
  return s;
}

// Format OpenSSL (CryptoJS): kunci & IV diturunkan dari kata sandi + salt lewat EVP_BytesToKey (MD5)
function decryptOpenSsl(ctBytes, saltBytes, password, ivBytes) {
  const pw = strToBytes(password);
  let d = [], prev = [];
  while (d.length < 48) {
    prev = md5(prev.concat(pw, saltBytes));
    d = d.concat(prev);
  }
  const key = d.slice(0, 32);
  const iv = ivBytes && ivBytes.length === 16 ? ivBytes : d.slice(32, 48);
  const rks = aesExpandKey(key);
  const out = [];
  let chain = iv;
  for (let i = 0; i + 16 <= ctBytes.length; i += 16) {
    const blk = ctBytes.slice(i, i + 16);
    const plain = aesDecryptBlock(blk, rks);
    for (let k = 0; k < 16; k++) out.push(plain[k] ^ chain[k]);
    chain = blk;
  }
  const pad = out[out.length - 1];
  if (pad < 1 || pad > 16) throw new Error('Kata sandi dekripsi tidak cocok');
  return out.slice(0, out.length - pad);
}

// Mengambil daftar gambar dari halaman chapter (data terenkripsi plugin "Chapter Images Protection")
function decryptChapterImages(html) {
  const start = html.indexOf("var chapter_data='");
  if (start < 0) return null;
  const end = html.indexOf("';", start + 18);
  if (end < 0) return null;
  const raw = html.substring(start + 18, end)
    .replace(/\\+\//g, '/')   // \/ atau \\/  ->  /
    .replace(/\\+"/g, '"');   // \"           ->  "
  const ct = (raw.match(/"ct"\s*:\s*"([^"]+)"/) || [])[1];
  const salt = (raw.match(/"s"\s*:\s*"([0-9a-fA-F]+)"/) || [])[1];
  const iv = (raw.match(/"iv"\s*:\s*"([0-9a-fA-F]+)"/) || [])[1];
  const nonce = (html.match(/wpmangaprotectornonce\s*=\s*'([^']+)'/) || [])[1];
  if (!ct || !salt || !nonce) throw new Error('Data gambar chapter tidak lengkap di halaman');
  const bytes = decryptOpenSsl(base64ToBytes(ct), hexToBytes(salt), nonce, iv ? hexToBytes(iv) : null);
  let v = JSON.parse(bytesToStr(bytes));
  if (typeof v === 'string') v = JSON.parse(v);
  if (!Array.isArray(v)) throw new Error('Format daftar gambar tidak dikenali');
  return v.map(function (u) { return absUrl(String(u).trim()); }).filter(function (u) { return u.indexOf('http') === 0; });
}

// Cadangan: chapter tanpa enkripsi (tag <img> biasa di area baca)
function plainChapterImages(html) {
  const at = html.indexOf('class="reading-content');
  if (at < 0) return [];
  let end = html.indexOf('class="row"', at);
  if (end < 0) end = html.indexOf('</article', at);
  const region = html.substring(at, end > at ? end : html.length);
  const out = [], seen = {};
  const re = /<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(region)) !== null) {
    const u = absUrl(imgFromTag(m[0]));
    if (!u || seen[u] || !/wp-manga\/data/i.test(u)) continue;
    seen[u] = true;
    out.push(u);
  }
  return out;
}

// ---------- daftar komik ----------
function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = getAttr(m[1], 'href');
    const sm = href.match(/\/series\/([^\/?#]+)\/?$/);
    if (!sm) continue;
    const img = m[2].match(/<img\b[^>]*>/i);
    if (!img) continue;
    const url = absUrl(href).replace(/\/*$/, '/');
    if (seen[url]) continue;
    seen[url] = true;
    let title = decodeEntities(getAttr(m[1], 'title')) || decodeEntities(getAttr(img[0], 'alt')) || sm[1].replace(/-/g, ' ');
    list.push({
      id: url,
      title: cleanText(title),
      cover_url: absUrl(imgFromTag(img[0])),
      latest_chapter: '',
      rating: '-',
      views: '-'
    });
  }
  return list;
}

function liBlocks(html) {
  const out = [];
  const re = /<li\b[^>]*class="([^"]*wp-manga-chapter[^"]*)"[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = re.exec(html)) !== null) out.push({ cls: m[1], inner: m[2] });
  return out;
}

function parseChapterList(html) {
  const chapters = [];
  const seen = {};
  for (const b of liBlocks(html)) {
    const a = b.inner.match(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const href = a[1].trim();
    const title = cleanText(a[2]) || 'Chapter';
    const coin = (b.cls.match(/coin-(\d+)/) || [])[1];
    const locked = /premium|premium-block/.test(b.cls) || href === '#' || href === '';
    const date = cleanText((b.inner.match(/chapter-release-date[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '') || '-';
    if (locked) {
      const key = 'locked:' + encodeURIComponent(title) + (coin ? ':' + coin : '');
      if (seen[key]) continue;
      seen[key] = true;
      chapters.push({ id: key, title: title + ' [terkunci' + (coin ? ', ' + coin + ' koin' : '') + ']', endpoint: key, date: date });
    } else {
      const url = absUrl(href);
      if (seen[url]) continue;
      seen[url] = true;
      chapters.push({ id: url, title: title, endpoint: url, date: date });
    }
  }
  return chapters;
}

var KonmikExtension = {
  async getList(page, query, filters) {
    page = page || 1;
    const order = filters && filters.sort === 'popular' ? 'views' : 'latest';
    const q = encodeURIComponent((query || '').trim());
    const base = page > 1 ? SITE + '/page/' + page + '/' : SITE + '/';
    const html = await fetchHtml(base + '?s=' + q + '&post_type=wp-manga&m_orderby=' + order);
    return { manga_list: parseCards(html) };
  },

  async getDetail(idOrSlug) {
    const url = seriesUrl(idOrSlug);
    const html = await fetchHtml(url);

    const h1 = ((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<span[^>]*badge[^>]*>[\s\S]*?<\/span>/gi, '');
    const title = cleanText(h1) || 'Tanpa Judul';

    // Genre: hanya milik komik ini (bukan dari daftar "Related Series")
    const cut = html.search(/Related Series|manga-discussion|related-manga/i);
    const head = cut > 0 ? html.substring(0, cut) : html;
    const genres = [];
    const gRe = /<a\b[^>]*href="[^"]*\/series-genre\/[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let g;
    while ((g = gRe.exec(head)) !== null) {
      const name = cleanText(g[1]);
      if (name && genres.indexOf(name) < 0) genres.push(name);
    }
    for (const gname of genres) {
      if (BLOCKED_TAGS.test(gname)) throw new Error('Komik ini disembunyikan oleh filter konten.');
    }

    let cover = '';
    const sum = head.match(/summary_image[\s\S]*?<img\b[^>]*>/i);
    if (sum) {
      const im = sum[0].match(/<img\b[^>]*>/i);
      if (im) cover = absUrl(imgFromTag(im[0]));
    }
    if (!cover) cover = absUrl((html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i) || [])[1] || '');

    const peopleOf = function (cls) {
      const blk = head.match(new RegExp(cls + '[^>]*>([\\s\\S]*?)<\\/div>', 'i'));
      if (!blk) return '';
      const names = [];
      const re = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
      let a;
      while ((a = re.exec(blk[1])) !== null) { const n = cleanText(a[1]); if (n) names.push(n); }
      return names.join(', ');
    };
    const author = peopleOf('author-content') || '-';
    const artist = peopleOf('artist-content') || author;

    let desc = '';
    const sm = html.match(/summary__content[^>]*>([\s\S]*?)<\/div>/i) || html.match(/description-summary[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
    if (sm) desc = cleanText(sm[1]);
    if (!desc) desc = cleanText((html.match(/name=["']description["'][^>]*content=["']([^"']*)["']/i) || [])[1] || '');
    if (!desc) desc = 'Tidak ada deskripsi.';

    // Daftar chapter: POST <seri>/ajax/chapters/ (cara yang dipakai situsnya)
    let chapters = [];
    try {
      const listHtml = await fetchHtml(url + 'ajax/chapters/?t=1', {
        method: 'POST',
        headers: Object.assign({ 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' }, HEADERS),
        body: ''
      });
      chapters = parseChapterList(listHtml);
    } catch (e) { chapters = []; }

    // Cadangan: ambil daftar dari panel samping halaman chapter pertama yang bisa dibuka
    if (!chapters.length) {
      const first = html.match(/href="([^"]*\/chapter-[^"#]*)"/i);
      if (first) {
        try { chapters = parseChapterList(await fetchHtml(absUrl(first[1]))); } catch (e2) { chapters = []; }
      }
    }

    return {
      title: title,
      cover_url: cover,
      description: desc,
      author: author,
      artist: artist,
      rating: '-',
      views: '-',
      genres: genres.length ? genres : ['Yuri'],
      chapters: chapters
    };
  },

  async getChapterImages(endpoint) {
    if (String(endpoint).indexOf('locked:') === 0) {
      throw new Error('Chapter ini berbayar/terkunci di YuriLab (perlu login dan koin di situsnya), jadi tidak bisa dibuka dari sini.');
    }
    const html = await fetchHtml(absUrl(endpoint));
    let imgs = null;
    try {
      imgs = decryptChapterImages(html);
    } catch (e) {
      throw new Error('Gagal membuka gambar chapter: ' + ((e && e.message) || e));
    }
    if (!imgs || !imgs.length) imgs = plainChapterImages(html);
    if (!imgs.length) throw new Error('Gambar chapter tidak ditemukan. Mungkin chapter ini terkunci atau situs mengubah pengamannya.');
    return imgs;
  }
};
