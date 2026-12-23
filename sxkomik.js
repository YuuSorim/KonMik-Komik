// ID: ext_sxkomik
// NAME: SXKomik
// TYPE: comic
// VERSION: 1.0.2
// COLOR: #EC4899
// ICON: https://www.google.com/s2/favicons?domain=sxkomik.art&sz=64
// REFERER: https://www.sxkomik.art/

const BASE = 'https://www.sxkomik.art';
const DOMAINS = [BASE, 'https://sxkomik.link']; // alamat resmi cadangan yang ditautkan di situsnya
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': BASE + '/',
  'Accept': 'text/html,application/xhtml+xml,*/*',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
  'Accept-Encoding': 'gzip, identity'
};

// Judul atau genre bertag konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;

async function getText(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  return await res.text();
}

function isChallenge(html) {
  return html.length < 30000 && /Just a moment|Attention Required|Checking your browser|cf-chl|challenge-platform/i.test(html);
}

// Mengambil halaman dari alamat utama; bila ditahan pemeriksaan keamanan, coba alamat resmi lainnya.
async function getPage(path) {
  let lastErr = '';
  for (const d of DOMAINS) {
    try {
      const html = await getText(d + path);
      if (isChallenge(html)) { lastErr = 'pemeriksaan keamanan di ' + d.replace(/^https?:\/\//, ''); continue; }
      return html;
    } catch (e) {
      lastErr = String((e && e.message) || e).substring(0, 60);
    }
  }
  throw new Error('Situs menahan aplikasi dengan pemeriksaan keamanan (Cloudflare) atau tidak merespons (' + lastErr + '). Coba lagi nanti.');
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
  return decodeEntities(String(s == null ? '' : s).replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function abs(u) {
  if (!u) return '';
  u = decodeEntities(u).trim();
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.charAt(0) === '/') return BASE + u;
  return u.replace(/^http:\/\//i, 'https://');
}

function first(re, str, def) {
  const m = re.exec(str);
  return m && m[1] != null ? m[1] : (def === undefined ? '' : def);
}

// Mengambil satu <img ...> pertama yang punya atribut src berupa URL penuh
function imgSrc(html) {
  const tag = /<img\b[^>]*>/i.exec(html);
  if (!tag) return '';
  const m = /\s(?:data-src|src)="(https?:[^"]+)"/.exec(tag[0]) || /\ssrc="([^"]+)"/.exec(tag[0]);
  return m ? abs(m[1]) : '';
}

function parseCards(html) {
  const out = [];
  const seen = {};
  const parts = html.split('<div class="group flex-shrink-0">');
  for (let i = 1; i < parts.length; i++) {
    const c = parts[i];
    const href = first(/<a href="(\/[^"?#]+)"/, c);
    if (!href || seen[href]) continue;
    const slug = href.replace(/^\//, '');
    if (!slug || slug.indexOf('/') >= 0) continue;
    let title = text(first(/line-clamp-2[^"]*">([\s\S]*?)<\/div>/, c));
    if (!title) title = decodeEntities(first(/<img[^>]*\salt="([^"]*)"/, c));
    const cover = imgSrc(c);
    if (!title) continue;
    seen[href] = true;
    const type = text(first(/text-xs text-white flex items-center">([^<]*)</, c));
    out.push({
      slug: slug,
      title: title,
      cover: cover,
      type: type,
      rating: text(first(/<!-- -->\s*([\d.]+)/, c)),
      chapter: text(first(/space-x-2 text-white">([^<]*)</, c))
    });
  }
  if (out.length) return out;

  // Cadangan: tautan /slug yang membungkus gambar sampul (tidak bergantung pada nama kelas)
  const re = /<a [^>]*href="(\/[a-z0-9][a-z0-9\-]*)"[^>]*>\s*<div[^>]*>\s*(<img\b[^>]*>)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const slug = m[1].replace(/^\//, '');
    if (seen[slug] || /^(all|bookmark|dmca|contact-us|privacy-policy|genre|list|search|read)$/.test(slug)) continue;
    const title = decodeEntities(first(/\salt="([^"]*)"/, m[2]));
    const sm = /\s(?:data-src|src)="(https?:[^"]+)"/.exec(m[2]);
    if (!title || title === 'Ads' || !sm) continue;
    seen[slug] = true;
    out.push({ slug: slug, title: title, cover: abs(sm[1]), type: '', rating: '', chapter: '' });
  }
  return out;
}

var KonmikExtension = {
  async getList(page, query, filters) {
    page = page || 1;
    const q = (query || '').trim();
    let path;
    if (q) {
      if (page > 1) return { manga_list: [] }; // hasil pencarian hanya satu halaman
      path = '/search?q=' + encodeURIComponent(q);
    } else {
      const sort = filters && filters.sort === 'popular' ? 'popular' : 'latest';
      path = '/list/' + sort + (page > 1 ? '/' + page : '');
    }
    const html = await getPage(path);
    const cards = parseCards(html);
    if (!cards.length && !q) {
      const head = html.replace(/\s+/g, ' ').substring(0, 160);
      throw new Error('Halaman daftar tidak berisi komik (' + html.length + ' karakter, awal: ' + head + ')');
    }
    const list = cards
      .filter((m) => !BLOCKED.test(m.title))
      .map((m) => ({
        id: m.slug,
        title: m.title,
        cover_url: m.cover,
        latest_chapter: m.chapter,
        rating: m.rating || '-',
        views: '-'
      }));
    return { manga_list: list };
  },

  async getDetail(slug) {
    slug = String(slug).replace(/^\//, '');
    const html = await getPage('/' + slug);

    const title = text(first(/<h1[^>]*>([\s\S]*?)<\/h1>/, html));
    if (!title) throw new Error('Komik tidak ditemukan');

    const genres = [];
    const gre = /<a href="\/genre\/[^"]+"[^>]*>\s*<div[^>]*>([\s\S]*?)<\/div>\s*<\/a>/g;
    let g;
    while ((g = gre.exec(html)) !== null) {
      const name = text(g[1]);
      if (name && genres.indexOf(name) < 0) genres.push(name);
    }
    if (BLOCKED.test(title) || genres.some((n) => BLOCKED.test(n))) {
      throw new Error('Komik ini disembunyikan.');
    }

    // Kotak info: pasangan label - nilai (Status, Type, Author, ...)
    const info = (label) => text(first(new RegExp('<span class="font-semibold">' + label + '</span><span[^>]*>([\\s\\S]*?)</span>'), html));
    const rating = text(first(/Rating<span[^>]*>([\s\S]*?)<\/span>/, html));

    // Sampul: gambar di kotak bersampul (alt="title"), cadangan: gambar besar pertama
    let cover = '';
    const cm = /<img[^>]*\salt="title"[^>]*>/.exec(html);
    if (cm) cover = imgSrc(cm[0]);
    if (!cover) cover = abs(first(/background-image:url\(&quot;(https?:[^&]+)&quot;\)/, html));

    const description = text(first(/<div class="Sinopsis">[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/, html)) || 'Tidak ada deskripsi.';
    const altTitle = text(first(/<div class="text-sm mt-4">([\s\S]*?)<\/div>/, html));

    const chapters = [];
    const seen = {};
    const cre = /<a [^>]*href="(\/read\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let c;
    while ((c = cre.exec(html)) !== null) {
      const href = c[1];
      if (seen[href]) continue;
      const spans = [];
      const sre = /<span[^>]*>([\s\S]*?)<\/span>/g;
      let s;
      while ((s = sre.exec(c[2])) !== null) spans.push(text(s[1]));
      // tombol "Chapter awal"/"Chapter baru" memakai teks yang sama dengan daftar; hanya ambil baris daftar
      if (c[0].indexOf('justify-between') < 0) continue;
      seen[href] = true;
      chapters.push({
        id: href,
        title: spans[0] || 'Chapter',
        endpoint: href,
        date: spans[1] || '-'
      });
    }

    return {
      title: title,
      cover_url: cover,
      description: (altTitle ? 'Judul lain: ' + altTitle + '\n\n' : '') + description,
      author: info('Author') || '-',
      artist: info('Author') || '-',
      rating: rating || '-',
      views: (info('Dilihat') || '-'),
      genres: genres.length ? genres : ['Komik'],
      chapters: chapters // urutan situs: terbaru di atas
    };
  },

  async getChapterImages(endpoint) {
    const path = endpoint.indexOf('http') === 0 ? endpoint.replace(/^https?:\/\/[^/]+/i, '') : endpoint;
    const html = await getPage(path);
    const images = [];
    const seen = {};
    const tre = /<img\b[^>]*>/gi;
    let t;
    while ((t = tre.exec(html)) !== null) {
      const tag = t[0];
      const sm = /\s(?:data-src|data-original|src)="(https?:[^"]+)"/.exec(tag);
      if (!sm) continue;
      const u = abs(sm[1]);
      const alt = first(/\salt="([^"]*)"/, tag);
      const isPage = /chapter/i.test(alt) || /\/\d{2}\/[0-9a-f]{40,}/.test(u);
      if (!isPage || /sxkomik\.art\/(images|logo)|banner|\.svg|\/ads?\//i.test(u) || seen[u]) continue;
      seen[u] = true;
      images.push(u);
    }
    if (!images.length) throw new Error('Gambar chapter belum tersedia di sumber.');
    return images;
  }
};
