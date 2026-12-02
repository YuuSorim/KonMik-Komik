// ID: ext_mikoroku
// NAME: Mikoroku
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #9D1018
// ICON: https://mikoroku.com/assets/icons/favicon-32x32.png
// REFERER: https://mikoroku.com/

const SITE = 'https://mikoroku.com';
const BLOGS = [
  'https://www.mikodrive.my.id',
  'https://www.yomidays.my.id'
];
const PAGE_SIZE = 24;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': SITE + '/',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Encoding': 'gzip, identity'
};

// Judul bertag konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED_TAGS = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;

let _catalog = null;
let _catalogAt = 0;

async function getText(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  return await res.text();
}

function parseJson(text, url) {
  let t = (text || '').replace(/^\s*\/\/[^\n]*\n/, '').trim();
  const jsonp = t.match(/^[\w$.]+\(([\s\S]*)\);?$/);
  if (jsonp) t = jsonp[1]; // buang pembungkus JSONP
  try {
    return JSON.parse(t);
  } catch (err) {
    throw new Error('Respons bukan JSON valid (' + (url || '') + ', ' + t.length + ' karakter). Awal isi: ' + t.substring(0, 120).replace(/\s+/g, ' '));
  }
}

// Membaca katalog dengan toleran: kalau JSON utuh gagal dibaca, setiap komik dibaca sendiri-sendiri.
function cleanJson(t) {
  return t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/:\s*(NaN|-?Infinity|undefined)(?=\s*[,}\]])/g, ':null');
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
        bad++;
        if (!firstErr) firstErr = String(e4) + ' :: ' + part.substring(0, 160);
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
  const json = parseCatalog(await getText(SITE + '/api/catalog/metadata'), SITE + '/api/catalog/metadata');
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

function chapterNumber(title) {
  const m = String(title).match(/chapter\s*([\d]+(?:\.\d+)?)/i) || String(title).match(/([\d]+(?:\.\d+)?)\s*$/);
  return m ? parseFloat(m[1]) : -1;
}

async function fetchFeed(blog, query) {
  const url = blog + '/feeds/posts/default?alt=json&max-results=500&q=' + encodeURIComponent(query);
  const json = parseJson(await getText(url));
  return (json.feed && json.feed.entry) || [];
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
    if (t.indexOf(c) === 0) return true;
  }
  return false;
}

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

    // Nama seri yang dipakai di blog (judul + judul alternatif)
    const candidates = [norm(m.title)];
    String(m.altTitle || '').split(';').forEach((s) => {
      const n = norm(s);
      if (n && candidates.indexOf(n) < 0) candidates.push(n);
    });

    let entries = [];
    let blogUsed = '';
    for (const blog of BLOGS) {
      try {
        const found = (await fetchFeed(blog, m.title)).filter((e) => entryMatchesSeries(e, candidates));
        if (found.length) {
          entries = found;
          blogUsed = blog;
          break;
        }
      } catch (err) { /* coba blog cadangan */ }
    }

    const chapters = entries.map((e) => {
      const title = (e.title && e.title.$t) || 'Chapter';
      const url = entryUrl(e);
      const endpoint = url + '#' + encodeURIComponent(title) + '@' + encodeURIComponent(blogUsed);
      return {
        id: endpoint,
        title: title.replace(new RegExp('^' + String(m.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '').trim() || title,
        endpoint: endpoint,
        date: fmtDate(e.published && e.published.$t),
        _n: chapterNumber(title)
      };
    }).filter((c) => c.id.indexOf('http') === 0);

    chapters.sort((a, b) => b._n - a._n); // terbaru di atas
    chapters.forEach((c) => { delete c._n; });

    const genres = Array.isArray(m.genres) ? m.genres.slice() : [];
    return {
      title: String(m.title).trim(),
      cover_url: coverOf(m),
      description: String(m.desc || 'Tidak ada deskripsi.').trim(),
      author: m.author || '-',
      artist: m.artist || m.author || '-',
      rating: m.rating ? String(m.rating) : '-',
      views: '-',
      genres: genres.length ? genres : ['Komik'],
      chapters: chapters
    };
  },

  async getChapterImages(endpoint) {
    // endpoint: <urlPost>#<judulChapter>@<blogYangDipakai>
    const at = endpoint.lastIndexOf('@');
    const hash = endpoint.indexOf('#');
    const postUrl = endpoint.substring(0, hash >= 0 ? hash : endpoint.length);
    const title = hash >= 0 ? decodeURIComponent(endpoint.substring(hash + 1, at > hash ? at : endpoint.length)) : '';
    const blogUsed = at > hash ? decodeURIComponent(endpoint.substring(at + 1)) : '';

    const blogs = blogUsed ? [blogUsed].concat(BLOGS.filter((b) => b !== blogUsed)) : BLOGS;
    const path = postUrl.replace(/^https?:\/\/[^/]+/i, '');

    let content = '';
    for (const blog of blogs) {
      try {
        // 1) Ambil langsung lewat path postingan
        const json = parseJson(await getText(blog + '/feeds/posts/default?alt=json&path=' + encodeURIComponent(path)));
        const direct = json.feed && json.feed.entry && json.feed.entry[0];
        if (direct && direct.content) { content = direct.content.$t; break; }
      } catch (err) { /* lanjut */ }
      try {
        // 2) Cadangan: cari lewat judul chapter
        const list = await fetchFeed(blog, title);
        const hit = list.find((e) => norm(e.title && e.title.$t) === norm(title)) || null;
        if (hit && hit.content) { content = hit.content.$t; break; }
      } catch (err) { /* lanjut */ }
    }
    if (!content) throw new Error('Gambar chapter tidak ditemukan');

    const images = [];
    const seen = {};
    const re = /<img[^>]+src=["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(content)) !== null) {
      const u = m[1].replace(/&amp;/g, '&');
      if (u.indexOf('http') !== 0 || seen[u]) continue;
      seen[u] = true;
      images.push(u);
    }
    return images;
  }
};
