// ID: ext_soulscans
// NAME: Soul Scans ID
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #B8127A
// ICON: https://imgk.soulscans.fit/api/uploads/site-branding/favicon-1783217076495-izt4sc.png
// REFERER: https://s2.soulscans.fit/

const SITE = 'https://s2.soulscans.fit';
const API = 'https://imgk.soulscans.fit/api';
const PAGE_SIZE = 24;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Referer': SITE + '/',
  'Accept': 'application/json, text/plain, */*'
};

// Judul bertag konten seksual yang melibatkan anak disembunyikan dan tidak dapat dibuka.
const BLOCKED = /\b(loli|lolicon|shota|shotacon|toddlercon|babycon)\b/i;

let _blocked = null; // kumpulan slug komik yang disembunyikan (diisi sekali)

async function getText(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  return await res.text();
}

// ---------- Utilitas teks ----------
// Aplikasi KonMik bisa "membuka" satu lapis escape JSON pada teks respons. Karena itu setiap
// pembacaan punya dua jalur: JSON.parse biasa, lalu pembaca berbasis pola yang tidak peduli escape.
function tryJson(t) {
  try { return JSON.parse(String(t).trim()); } catch (e) { return null; }
}

function unesc(s) {
  return String(s == null ? '' : s)
    .replace(/\\u([0-9a-fA-F]{4})/g, (x, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(["\/])/g, '$1')
    .replace(/\\n/g, '\n');
}

function fixUrl(u) {
  if (!u) return '';
  let s = String(u).trim().replace(/\\\//g, '/');
  s = s.replace(/^https?:\/\/127\.0\.0\.1:3000/, 'https://imgk.soulscans.fit');
  if (s.indexOf('//') === 0) s = 'https:' + s;
  if (s.charAt(0) === '/') s = 'https://imgk.soulscans.fit' + s;
  s = s.replace(/^http:\/\//i, 'https://'); // Android menolak gambar tanpa enkripsi (http)
  return s;
}

function pick(re, text, def) {
  const m = re.exec(text);
  return m && m[1] != null ? unesc(m[1]) : (def === undefined ? '' : def);
}

function fmtCount(n) {
  n = Number(n) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

function chNum(v) {
  const n = parseFloat(v);
  return isNaN(n) ? '' : String(n);
}

// ---------- Pembaca daftar / pencarian ----------
function looseItem(seg) {
  const alt = pick(/"alternative_titles"\s*:\s*\[([\s\S]*?)\]\s*,\s*"synopsis"/, seg, '');
  const alts = [];
  const are = /"([^"]+)"/g;
  let am;
  while ((am = are.exec(alt)) !== null) alts.push(unesc(am[1]));
  return {
    slug: pick(/"slug"\s*:\s*"([^"]+)"/, seg),
    title: pick(/"title"\s*:\s*"([\s\S]*?)"\s*,\s*"slug"/, seg),
    alternative_titles: alts,
    synopsis: pick(/"synopsis"\s*:\s*"([\s\S]*?)"\s*,\s*"poster_image_url"/, seg),
    poster_image_url: pick(/"poster_image_url"\s*:\s*"([^"]*)"/, seg),
    banner_image_url: pick(/"banner_image_url"\s*:\s*"([^"]*)"/, seg),
    rating_average: pick(/"rating_average"\s*:\s*"?([\d.]+)/, seg, ''),
    view_count: pick(/"view_count"\s*:\s*(\d+)/, seg, '0'),
    comic_subtype: pick(/"comic_subtype"\s*:\s*"([^"]*)"/, seg),
    comic_status: pick(/"comic_status"\s*:\s*"([^"]*)"/, seg),
    series_latest_chapter_number: pick(/"series_latest_chapter_number"\s*:\s*"?([\d.]+)/, seg, ''),
    primary_genre: pick(/"primary_genre"\s*:\s*"([^"]*)"/, seg),
    author_name: pick(/"author_name"\s*:\s*"([^"]*)"/, seg),
    artist_name: pick(/"artist_name"\s*:\s*"([^"]*)"/, seg),
    updated_at: pick(/"updated_at"\s*:\s*"([^"]*)"/, seg)
  };
}

function parseSearch(text) {
  const j = tryJson(text);
  if (j && Array.isArray(j.data)) {
    return { items: j.data, total: Number(j.total) || 0, pages: Number(j.total_pages) || 1 };
  }
  const marks = [];
  const idRe = /\{\s*"id"\s*:\s*"[0-9a-fA-F-]{36}"\s*,\s*"type"\s*:\s*"COMIC"/g;
  let m;
  while ((m = idRe.exec(text)) !== null) marks.push(m.index);
  const items = [];
  for (let k = 0; k < marks.length; k++) {
    items.push(looseItem(text.substring(marks[k], k + 1 < marks.length ? marks[k + 1] : text.length)));
  }
  return {
    items: items.filter((x) => x.slug),
    total: Number(pick(/"total"\s*:\s*(\d+)/, text, '0')) || 0,
    pages: Number(pick(/"total_pages"\s*:\s*(\d+)/, text, '1')) || 1
  };
}

// ---------- Daftar komik yang disembunyikan ----------
function parseGenres(text) {
  const j = tryJson(text);
  const out = [];
  if (Array.isArray(j)) {
    j.forEach((g) => { if (g && g.name) out.push({ id: g.id, slug: g.slug, name: g.name }); });
    return out;
  }
  const re = /"id"\s*:\s*"([^"]+)"\s*,\s*"slug"\s*:\s*"([^"]+)"\s*,\s*"name"\s*:\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(text)) !== null) out.push({ id: m[1], slug: m[2], name: unesc(m[3]) });
  return out;
}

// Mencari komik bertag yang disembunyikan lewat filter genre milik API (dilakukan sekali).
async function ensureBlocked() {
  if (_blocked) return _blocked;
  const set = {};
  _blocked = set; // tandai agar tidak diulang walaupun gagal
  try {
    const genres = parseGenres(await getText(API + '/genres')).filter((g) => BLOCKED.test(g.name));
    if (!genres.length) return set;
    const base = parseSearch(await getText(API + '/search?type=COMIC&limit=1&page=1')).total;
    for (const g of genres) {
      let found = false;
      for (const param of ['genre', 'genres']) {
        for (const val of [g.slug, g.id]) {
          if (!val || found) continue;
          try {
            const first = parseSearch(await getText(API + '/search?type=COMIC&limit=50&page=1&' + param + '=' + encodeURIComponent(val)));
            if (first.total > 0 && first.total < base) {
              first.items.forEach((x) => { set[x.slug] = true; });
              for (let p = 2; p <= Math.min(first.pages, 8); p++) {
                const r = parseSearch(await getText(API + '/search?type=COMIC&limit=50&page=' + p + '&' + param + '=' + encodeURIComponent(val)));
                r.items.forEach((x) => { set[x.slug] = true; });
              }
              found = true;
            }
          } catch (e) { /* coba kombinasi lain */ }
        }
      }
    }
  } catch (e) { /* bila gagal, penyaringan tetap dilakukan saat komik dibuka */ }
  return set;
}

// ---------- Pembaca detail & chapter ----------
function parseDetail(text) {
  const j = tryJson(text);
  if (j && j.slug) {
    return {
      title: j.title,
      slug: j.slug,
      synopsis: j.synopsis || '',
      poster: j.poster_image_url || j.banner_image_url,
      author: j.author_name,
      artist: j.artist_name,
      rating: j.rating_average,
      views: j.view_count,
      genres: (j.genres || []).map((g) => g.name),
      units: (j.units || []).map((u) => ({ number: u.number, slug: u.slug, title: u.title, created_at: u.created_at, locked: !!u.is_locked }))
    };
  }
  const gi = text.search(/"genres"\s*:\s*\[/);
  const ui = text.search(/"units"\s*:\s*\[/);
  const head = text.substring(0, ui >= 0 ? ui : text.length);
  const unitText = ui >= 0 ? text.substring(ui, gi > ui ? gi : text.length) : '';
  const genreText = gi >= 0 ? text.substring(gi) : '';

  const units = [];
  const ure = /"number"\s*:\s*"([\d.]+)"[\s\S]*?"slug"\s*:\s*"([^"]+)"\s*,\s*"title"\s*:\s*"([\s\S]*?)"\s*,\s*"cover_image_url"[\s\S]*?"created_at"\s*:\s*"([^"]+)"[\s\S]*?"is_locked"\s*:\s*(true|false)/g;
  let m;
  while ((m = ure.exec(unitText)) !== null) {
    units.push({ number: m[1], slug: m[2], title: unesc(m[3]), created_at: m[4], locked: m[5] === 'true' });
  }
  const genres = [];
  const gm = /"genres"\s*:\s*\[([\s\S]*?)\]\s*,\s*"uploaders"/.exec(genreText) || /"genres"\s*:\s*\[([\s\S]*?)\]/.exec(genreText);
  if (gm) {
    const nre = /"name"\s*:\s*"([^"]*)"/g;
    let nm;
    while ((nm = nre.exec(gm[1])) !== null) genres.push(unesc(nm[1]));
  }
  const it = looseItem(head);
  return {
    title: it.title,
    slug: it.slug,
    synopsis: it.synopsis,
    poster: it.poster_image_url || it.banner_image_url,
    author: it.author_name,
    artist: it.artist_name,
    rating: it.rating_average,
    views: it.view_count,
    genres: genres,
    units: units
  };
}

function parsePages(text) {
  const j = tryJson(text);
  let pages = [];
  let locked = false;
  if (j && j.chapter) {
    pages = (j.chapter.pages || []).map((p) => ({ n: Number(p.page_number) || 0, url: p.image_url }));
    locked = !!j.chapter.is_locked;
  } else {
    const re = /"page_number"\s*:\s*(\d+)\s*,\s*"image_url"\s*:\s*"([^"]+)"/g;
    let m;
    while ((m = re.exec(text)) !== null) pages.push({ n: Number(m[1]), url: m[2] });
    locked = /"is_locked"\s*:\s*true/.test(text.substring(0, Math.max(0, text.search(/"pages"\s*:\s*\[/))));
  }
  pages.sort((a, b) => a.n - b.n);
  return { urls: pages.map((p) => fixUrl(p.url)).filter((u) => u.indexOf('http') === 0), locked: locked };
}

var KonmikExtension = {
  async getList(page, query, filters) {
    page = page || 1;
    const sort = filters && filters.sort === 'popular' ? 'popular' : 'latest';
    const q = (query || '').trim();
    let url = API + '/search?type=COMIC&limit=' + PAGE_SIZE + '&page=' + page + '&sort=' + sort + '&order=desc';
    if (q) url += '&q=' + encodeURIComponent(q);

    const res = parseSearch(await getText(url));
    const blocked = await ensureBlocked();
    const list = res.items
      .filter((m) => m.slug && !blocked[m.slug] && !BLOCKED.test(String(m.primary_genre || '')))
      .map((m) => ({
        id: m.slug,
        title: String(m.title || m.slug).trim(),
        cover_url: fixUrl(m.poster_image_url) || fixUrl(m.banner_image_url),
        latest_chapter: chNum(m.series_latest_chapter_number) ? 'Ch. ' + chNum(m.series_latest_chapter_number) : '',
        rating: m.rating_average ? String(m.rating_average) : '-',
        views: fmtCount(m.view_count)
      }));
    return { manga_list: list };
  },

  async getDetail(slug) {
    const d = parseDetail(await getText(API + '/series/comic/' + encodeURIComponent(slug)));
    if (!d.title) throw new Error('Komik tidak ditemukan');
    if (d.genres.some((g) => BLOCKED.test(g))) throw new Error('Komik ini disembunyikan.');

    const chapters = d.units
      .slice()
      .sort((a, b) => parseFloat(b.number) - parseFloat(a.number)) // terbaru di atas
      .map((u) => {
        const id = slug + '|' + u.slug;
        return {
          id: id,
          title: (u.title && String(u.title).trim()) || 'Chapter ' + chNum(u.number),
          endpoint: id,
          date: u.created_at ? String(u.created_at).substring(0, 10) : '-'
        };
      });

    return {
      title: String(d.title).trim(),
      cover_url: fixUrl(d.poster),
      description: unesc(d.synopsis) || 'Tidak ada deskripsi.',
      author: d.author || '-',
      artist: d.artist || d.author || '-',
      rating: d.rating ? String(d.rating) : '-',
      views: fmtCount(d.views),
      genres: d.genres.length ? d.genres : ['Komik'],
      chapters: chapters
    };
  },

  async getChapterImages(endpoint) {
    const cut = endpoint.indexOf('|');
    const comic = cut >= 0 ? endpoint.substring(0, cut) : '';
    const chapter = cut >= 0 ? endpoint.substring(cut + 1) : endpoint;
    const res = parsePages(await getText(API + '/series/comic/' + encodeURIComponent(comic) + '/chapter/' + encodeURIComponent(chapter)));
    if (!res.urls.length) {
      throw new Error(res.locked ? 'Chapter ini terkunci (premium) dan tidak bisa dibuka di sini.' : 'Gambar chapter belum tersedia di sumber.');
    }
    return res.urls;
  }
};
