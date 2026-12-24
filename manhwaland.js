// ID: ext_manhwaland
// NAME: Manhwaland
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #8224E3
// ICON: https://www.google.com/s2/favicons?domain=manhwaland.baby&sz=64
// REFERER: https://www.manhwaland.baby/

const BASE = 'https://www.manhwaland.baby';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': BASE + '/',
  'Accept': 'text/html,application/xhtml+xml,*/*',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
  'Accept-Encoding': 'gzip, identity'
};

// Komik atau genre bertag konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;
const BLOCKED_GENRE_SLUGS = ['shota', 'shotacon', 'loli', 'lolicon', 'toddlercon'];

let _blocked = null; // slug komik yang disembunyikan (diisi sekali dari arsip genre)

async function getText(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  return await res.text();
}

function isChallenge(html) {
  return html.length < 30000 && /Just a moment|Attention Required|Checking your browser|cf-chl|challenge-platform/i.test(html);
}

async function getPage(path) {
  const html = await getText(BASE + path);
  if (isChallenge(html)) {
    throw new Error('Situs menahan aplikasi dengan pemeriksaan keamanan (Cloudflare). Coba lagi nanti.');
  }
  return html;
}

function decodeEntities(s) {
  return String(s == null ? '' : s)
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

function text(s) {
  return decodeEntities(String(s == null ? '' : s)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function abs(u) {
  if (!u) return '';
  u = decodeEntities(u).trim().replace(/\\\//g, '/');
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.charAt(0) === '/') return BASE + u;
  return u.replace(/^http:\/\//i, 'https://');
}

function first(re, str, def) {
  const m = re.exec(str);
  return m && m[1] != null ? m[1] : (def === undefined ? '' : def);
}

function slugOf(href) {
  const m = /\/manga\/([^\/?#]+)/.exec(href || '');
  return m ? m[1] : '';
}

// Kartu komik pada halaman daftar / pencarian / arsip genre
function parseCards(html) {
  const out = [];
  const seen = {};
  const parts = html.split('<div class="bs">');
  for (let i = 1; i < parts.length; i++) {
    const c = parts[i];
    const href = first(/<a href="([^"]+)"/, c);
    const slug = slugOf(href);
    if (!slug || seen[slug]) continue;
    let title = decodeEntities(first(/<a href="[^"]*"\s+title="([^"]*)"/, c));
    if (!title) title = text(first(/<div class="tt">([\s\S]*?)<\/div>/, c));
    if (!title) continue;
    seen[slug] = true;
    const img = /<img\b[^>]*>/i.exec(c);
    let cover = '';
    if (img) {
      const sm = /\s(?:data-src|src)="(https?:[^"]+)"/.exec(img[0]);
      cover = sm ? abs(sm[1]) : '';
    }
    out.push({
      slug: slug,
      title: title,
      cover: cover,
      chapter: text(first(/<div class="epxs">([\s\S]*?)<\/div>/, c)),
      rating: text(first(/<div class="numscore">([\s\S]*?)<\/div>/, c)),
      type: first(/<span class="type (\w+)"/, c)
    });
  }
  return out;
}

// Mencari komik bertag yang disembunyikan lewat arsip genre situs (dilakukan sekali)
async function ensureBlocked() {
  if (_blocked) return _blocked;
  const set = {};
  _blocked = set;
  for (const g of BLOCKED_GENRE_SLUGS) {
    for (let p = 1; p <= 12; p++) {
      try {
        const html = await getText(BASE + '/genres/' + g + '/' + (p > 1 ? 'page/' + p + '/' : ''));
        const cards = parseCards(html);
        if (!cards.length) break;
        cards.forEach((c) => { set[c.slug] = true; });
        if (!/class="next page-numbers"/.test(html)) break;
      } catch (e) { break; } // genre tidak ada atau halaman habis
    }
  }
  return set;
}

var KonmikExtension = {
  async getList(page, query, filters) {
    page = page || 1;
    const q = (query || '').trim();
    let path;
    if (q) {
      path = (page > 1 ? '/page/' + page + '/' : '/') + '?s=' + encodeURIComponent(q);
    } else {
      const order = filters && filters.sort === 'popular' ? 'popular' : 'update';
      path = '/manga/?order=' + order + (page > 1 ? '&page=' + page : '');
    }
    const html = await getPage(path);
    const cards = parseCards(html);
    if (!cards.length && !q && page === 1) {
      throw new Error('Halaman daftar tidak berisi komik (' + html.length + ' karakter, awal: ' + html.replace(/\s+/g, ' ').substring(0, 140) + ')');
    }
    const blocked = await ensureBlocked();
    return {
      manga_list: cards
        .filter((m) => !blocked[m.slug] && !BLOCKED.test(m.title))
        .map((m) => ({
          id: m.slug,
          title: m.title,
          cover_url: m.cover,
          latest_chapter: m.chapter,
          rating: m.rating || '-',
          views: '-'
        }))
    };
  },

  async getDetail(slug) {
    slug = String(slug).replace(/^\/?(manga\/)?/, '').replace(/\/$/, '');
    const html = await getPage('/manga/' + slug + '/');

    const title = text(first(/<h1 class="entry-title"[^>]*>([\s\S]*?)<\/h1>/, html));
    if (!title) throw new Error('Komik tidak ditemukan');

    const genres = [];
    const gbox = first(/<div class="seriestugenre">([\s\S]*?)<\/div>/, html);
    const gre = /<a [^>]*href="[^"]*\/genres\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
    let g;
    while ((g = gre.exec(gbox)) !== null) {
      const n = text(g[1]);
      if (n && genres.indexOf(n) < 0) genres.push(n);
    }
    if (BLOCKED.test(title) || genres.some((n) => BLOCKED.test(n))) {
      throw new Error('Komik ini disembunyikan.');
    }

    const row = (label) => text(first(new RegExp('<td>\\s*' + label + '\\s*</td>\\s*<td>([\\s\\S]*?)</td>', 'i'), html));
    const alt = text(first(/<div class="seriestualt">([\s\S]*?)<\/div>/, html));
    let synopsis = text(first(/<div class="entry-content entry-content-single"[^>]*>([\s\S]*?)<\/div>\s*<div class="lastend">/, html));
    if (!synopsis) synopsis = text(first(/itemprop="description"[^>]*>([\s\S]*?)<\/div>/, html));

    const cm = /<div class="thumb"[^>]*>[\s\S]*?<img\b[^>]*>/.exec(html);
    let cover = '';
    if (cm) {
      const sm = /\s(?:data-src|src)="(https?:[^"]+)"/.exec(cm[0].substring(cm[0].lastIndexOf('<img')));
      cover = sm ? abs(sm[1]) : '';
    }

    const chapters = [];
    const seen = {};
    const lre = /<li data-num="[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
    let l;
    while ((l = lre.exec(html)) !== null) {
      const href = first(/<div class="eph-num">\s*<a href="([^"]+)"/, l[1]);
      if (!href || seen[href]) continue;
      seen[href] = true;
      const path = href.replace(/^https?:\/\/[^\/]+/i, '');
      chapters.push({
        id: path,
        title: text(first(/<span class="chapternum">([\s\S]*?)<\/span>/, l[1])) || 'Chapter',
        endpoint: path,
        date: text(first(/<span class="chapterdate">([\s\S]*?)<\/span>/, l[1])) || '-'
      });
    }

    return {
      title: title,
      cover_url: cover,
      description: (alt ? 'Judul lain: ' + alt + '\n\n' : '') + (synopsis || 'Tidak ada deskripsi.'),
      author: row('Author') || '-',
      artist: row('Artist') || row('Author') || '-',
      rating: text(first(/itemprop="ratingValue"[^>]*content="([^"]*)"/, html)) || '-',
      views: '-',
      genres: genres.length ? genres : ['Komik'],
      chapters: chapters // urutan situs: terbaru di atas
    };
  },

  async getChapterImages(endpoint) {
    const path = endpoint.indexOf('http') === 0 ? endpoint.replace(/^https?:\/\/[^\/]+/i, '') : endpoint;
    const html = await getPage(path);

    let images = [];
    // Data pembaca: ts_reader.run({... "sources":[{"images":[ ... ]}] ...})
    const blocks = [];
    const bre = /"images"\s*:\s*\[([\s\S]*?)\]/g;
    let b;
    while ((b = bre.exec(html)) !== null) blocks.push(b[1]);
    for (const blk of blocks) {
      const urls = [];
      const ure = /"([^"]+)"/g;
      let u;
      while ((u = ure.exec(blk)) !== null) {
        const url = abs(u[1]);
        if (url.indexOf('http') === 0 && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url)) urls.push(url);
      }
      if (urls.length) { images = urls; break; } // server pertama yang berisi gambar
    }

    // Cadangan: tag <img> di area baca
    if (!images.length) {
      const area = html.substring(Math.max(0, html.indexOf('id="readerarea"')));
      const tre = /<img\b[^>]*>/gi;
      let t;
      while ((t = tre.exec(area)) !== null) {
        const sm = /\s(?:data-src|data-lazy-src|src)="(https?:[^"]+)"/.exec(t[0]);
        if (sm && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(sm[1]) && !/\/themes\/|\/assets\//.test(sm[1])) images.push(abs(sm[1]));
      }
    }

    const out = [];
    const seen = {};
    images.forEach((u) => { if (!seen[u]) { seen[u] = true; out.push(u); } });
    if (!out.length) throw new Error('Gambar chapter belum tersedia di sumber.');
    return out;
  }
};
