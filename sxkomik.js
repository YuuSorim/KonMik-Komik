// ID: ext_sxkomik
// NAME: SXKomik (ID)
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #D81B60
// ICON: https://www.sxkomik.art/images/logo.png
// REFERER: https://www.sxkomik.art/

const SITE = 'https://www.sxkomik.art';
const TIMEOUT = 40000; // sengaja longgar untuk koneksi lambat
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': SITE + '/',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

// Komik bertag/berjudul konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;

// Alamat satu segmen yang BUKAN halaman komik
const RESERVED = ['all', 'bookmark', 'genre', 'list', 'read', 'dmca', 'privacy-policy', 'contact-us', 'pasang-iklan', 'install_app', 'search', 'login', 'register', 'images', 'sitemap', 'sitemap.xml', 'robots.txt', 'logo.png'];

function withTimeout(p, ms) {
  if (typeof setTimeout !== 'function') return p;
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error('timeout ' + Math.round(ms / 1000) + ' dtk')); }, ms);
    p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}

async function fetchHtml(url) {
  const res = await withTimeout(fetch(url, { headers: HEADERS }), TIMEOUT);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' saat memuat ' + url);
  return await withTimeout(res.text(), TIMEOUT);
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
  return decodeEntities(String(s).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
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
    if (v && v.indexOf('data:') !== 0 && !/\.svg(\?|$)/i.test(v)) {
      const u = absUrl(decodeEntities(v).trim());
      const w = u.match(/\/_next\/image\?url=([^&]+)/i);
      if (w) { try { return decodeURIComponent(w[1]); } catch (e) { return u; } }
      return u;
    }
  }
  return '';
}

function absUrl(u) {
  if (!u) return '';
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.charAt(0) === '/') return SITE + u;
  return u;
}

// Mengembalikan slug komik dari alamat, atau '' kalau bukan halaman komik
function slugFromHref(href) {
  const u = absUrl(String(href || '').trim());
  const m = u.match(/^https?:\/\/(?:www\.)?sxkomik\.art\/([^\/?#]+)\/?$/i);
  if (!m) return '';
  const slug = m[1];
  if (RESERVED.indexOf(slug.toLowerCase()) >= 0 || slug.indexOf('.') >= 0) return '';
  return slug;
}

function seriesUrl(idOrSlug) {
  if (/^https?:\/\//i.test(idOrSlug)) return idOrSlug.replace(/\/+$/, '');
  return SITE + '/' + String(idOrSlug).replace(/^\/+|\/+$/g, '');
}

// ---------- daftar komik ----------
function parseCards(html) {
  const order = [];
  const info = {};
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const slug = slugFromHref(getAttr(m[1], 'href'));
    if (!slug) continue;
    if (!info[slug]) { info[slug] = { slug: slug, at: m.index, end: 0, title: '', cover: '' }; order.push(slug); }
    const it = info[slug];
    it.end = re.lastIndex;
    const img = m[2].match(/<img\b[^>]*>/i);
    if (img && !it.cover) it.cover = imgFromTag(img[0]);
    const t = decodeEntities(getAttr(m[1], 'title')) || (img ? decodeEntities(getAttr(img[0], 'alt')) : '') || cleanText(m[2]);
    if (t && !it.title && t.length > 1) it.title = t.replace(/\s+/g, ' ').trim();
  }
  const list = [];
  for (let i = 0; i < order.length; i++) {
    const it = info[order[i]];
    const next = i + 1 < order.length ? info[order[i + 1]].at : html.length;
    if (!it.cover) {
      // Cadangan: gambar kartu bisa berada di luar tautan; cari <img> di sekitar kartu ini
      const from = i > 0 ? info[order[i - 1]].end : Math.max(0, it.at - 800);
      const seg = html.substring(Math.max(from, it.at - 800), next);
      const re2 = /<img\b[^>]*>/gi;
      let im2;
      while ((im2 = re2.exec(seg)) !== null) {
        const u = imgFromTag(im2[0]);
        if (u && !/logo|banner|histats|favicon/i.test(u)) { it.cover = u; break; }
      }
    }
    const text = cleanText(html.substring(it.at, next));
    const rating = (text.match(/(?:Manhwa|Manga|Manhua|Comic|Doujin|Webtoon)\s*[·•]\s*([\d.]+)/i) || text.match(/[·•]\s*([\d.]+)/) || [])[1] || '-';
    const ch = (text.match(/Chapter\s*(\d+(?:\.\d+)?)/i) || [])[1];
    const title = it.title || it.slug.replace(/-/g, ' ');
    if (BLOCKED.test(title)) continue;
    list.push({
      id: SITE + '/' + it.slug,
      title: title,
      cover_url: it.cover,
      latest_chapter: ch ? 'Ch. ' + ch : '',
      rating: rating,
      views: '-'
    });
  }
  return list;
}

function listUrl(kind, page) {
  return SITE + '/list/' + kind + (page > 1 ? '/' + page : '');
}

// ---------- detail ----------
function parseChapters(html, slug) {
  const out = [];
  const seen = {};
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = absUrl(getAttr(m[1], 'href'));
    const hm = href.match(/\/read\/([^\/?#]+?)-chapter-(\d+(?:-\d+)?)\/?(?:[?#].*)?$/i);
    if (!hm) continue;
    if (slug && hm[1].toLowerCase() !== String(slug).toLowerCase()) continue;
    const url = href.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const num = hm[2].replace('-', '.');
    const text = cleanText(m[2]);
    const date = (text.match(/(\d+\s*(?:detik|menit|jam|hari|minggu|bulan|tahun|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s*(?:yang\s*)?lalu)/i) || [])[1] || '-';
    if (seen[url]) {
      // tautan yang sama muncul lagi (misalnya tombol "Chapter baru"): lengkapi tanggalnya bila belum ada
      if (date !== '-' && seen[url].date === '-') seen[url].date = date;
      continue;
    }
    const item = { id: url, title: 'Chapter ' + num, endpoint: url, date: date, _n: parseFloat(num) };
    seen[url] = item;
    out.push(item);
  }
  out.sort(function (a, b) { return b._n - a._n; }); // terbaru di atas
  out.forEach(function (c) { delete c._n; });
  return out;
}

var KonmikExtension = {
  async getList(page, query, filters) {
    page = page || 1;
    const q = (query || '').trim().toLowerCase();

    if (!q) {
      const kind = filters && filters.sort === 'popular' ? 'popular' : 'latest';
      return { manga_list: parseCards(await fetchHtml(listUrl(kind, page))) };
    }

    // Pencarian bawaan situs: /search?q=<kata>&page=<n>
    const url = SITE + '/search?q=' + encodeURIComponent((query || '').trim()) + (page > 1 ? '&page=' + page : '');
    return { manga_list: parseCards(await fetchHtml(url)) };
  },

  async getDetail(idOrSlug) {
    const url = seriesUrl(idOrSlug);
    const slug = url.replace(/^https?:\/\/[^\/]+\//, '');
    const html = await fetchHtml(url);

    const title = cleanText((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '') || slug.replace(/-/g, ' ');

    // Genre dari tautan /genre/<nama>
    const genres = [];
    const gRe = /<a\b[^>]*href="[^"]*\/genre\/[^"\/?#]+"[^>]*>([\s\S]*?)<\/a>/gi;
    let g;
    while ((g = gRe.exec(html)) !== null) {
      const name = cleanText(g[1]);
      if (name && genres.indexOf(name) < 0) genres.push(name);
    }
    for (const name of genres) {
      if (BLOCKED.test(name)) throw new Error('Komik ini disembunyikan oleh filter konten.');
    }
    if (BLOCKED.test(title)) throw new Error('Komik ini disembunyikan oleh filter konten.');

    // Cover: gambar berpola /01/<hex>.jpg, cadangan og:image
    let cover = '';
    const imgRe = /<img\b[^>]*>/gi;
    let im;
    while ((im = imgRe.exec(html)) !== null) {
      const u = imgFromTag(im[0]);
      if (u && /\/\d+\/[0-9a-f]{30,}(\.[a-z]+)?(\?|$)/i.test(u) && u.indexOf('/read/') < 0) { cover = u; break; }
    }
    if (!cover) cover = absUrl((html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i) || [])[1] || '');

    // Info singkat: Rating / Status / Type / Author
    const h1At = html.search(/<h1/i);
    const sinAt = html.search(/Sinopsis/i);
    const infoText = cleanText(html.substring(h1At >= 0 ? h1At : 0, sinAt > h1At ? sinAt : Math.min(html.length, (h1At >= 0 ? h1At : 0) + 4000)));
    const field = function (label, stop) {
      const m = infoText.match(new RegExp(label + '\\s*[:\\n ]\\s*([^\\n]+?)\\s*(?=' + stop + '|\\n|$)', 'i'));
      return m ? m[1].trim() : '';
    };
    const rating = (infoText.match(/Rating\s*[:\n ]\s*([\d.]+)/i) || [])[1] || '-';
    const author = field('Author', 'Released|Total Chapter|Last Update|Dilihat') || '-';

    let desc = '';
    const sm = html.match(/class="Sinopsis"[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i);
    if (sm) desc = cleanText(sm[1]);
    if (!desc) desc = cleanText((html.match(/name=["']description["'][^>]*content=["']([^"']*)["']/i) || [])[1] || '');
    if (!desc) desc = 'Tidak ada deskripsi.';

    return {
      title: title,
      cover_url: cover,
      description: desc,
      author: author,
      artist: author,
      rating: rating,
      views: '-',
      genres: genres.length ? genres : ['Dewasa'],
      chapters: parseChapters(html, slug)
    };
  },

  async getChapterImages(endpoint) {
    const html = await fetchHtml(absUrl(endpoint));
    const out = [];
    const seen = {};
    const re = /<img\b[^>]*>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const tag = m[0];
      const u = imgFromTag(tag);
      if (!u || seen[u]) continue;
      if (u.indexOf(SITE) === 0 || /histats|banner|logo|favicon|\/ads?\//i.test(u)) continue;
      const looksPage = /\/\d+\/[0-9a-f]{30,}\.(?:jpe?g|png|webp|gif|avif)(\?|$)/i.test(u) || /chapter/i.test(getAttr(tag, 'alt') + ' ' + getAttr(tag, 'title'));
      if (!looksPage) continue;
      seen[u] = true;
      out.push(u);
    }
    if (!out.length) throw new Error('Gambar chapter tidak ditemukan di halaman ini.');
    return out;
  }
};
