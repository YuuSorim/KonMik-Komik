// ID: ext_komikcast
// NAME: Komikcast
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #085CD8
// ICON: https://komikcast.top/favicon-48.png?v=kc3
// REFERER: https://komikcast.top/

const BASE = 'https://komikcast.top';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Referer': BASE + '/',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
};

// Judul bergenre ini tidak akan dibuka oleh ekstensi (detail & chapter ditolak).
const BLOCKED_GENRES = ['loli', 'lolicon', 'shota', 'shotacon', 'toddlercon', 'underage'];

// ---------- helper ----------
async function fetchText(url) {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' untuk ' + url);
    return await res.text();
}

// Ringkasan isi halaman untuk pesan error (judul + potongan teks)
function snippet(html) {
    const title = strip(pick(/<title[^>]*>([\s\S]*?)<\/title>/i, html));
    const body = strip((html || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')).substring(0, 140);
    return '[' + (html || '').length + ' byte] judul="' + title + '" isi="' + body + '"';
}

function decode(s) {
    return (s || '')
        .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
        .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
}

function strip(s) {
    return decode((s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

function pick(re, str, def) {
    const m = re.exec(str || '');
    return m && m[1] !== undefined ? m[1].trim() : (def === undefined ? '' : def);
}

function absUrl(u) {
    if (!u) return '';
    u = decode(u.trim());
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.charAt(0) === '/') return BASE + u;
    return u;
}

function slugOf(u) {
    return String(u || '').replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();
}

function seriesUrl(id) {
    if (/^https?:\/\//i.test(id)) return id.replace(/[?#].*$/, '').replace(/\/+$/, '');
    return BASE + '/' + String(id).replace(/^\/+|\/+$/g, '');
}

function isBlocked(slugs) {
    for (let i = 0; i < slugs.length; i++) {
        if (BLOCKED_GENRES.indexOf(String(slugs[i]).toLowerCase()) >= 0) return true;
    }
    return false;
}

// Genre (slug + nama) dari halaman detail
function parseGenres(html) {
    const out = [];
    const re = /<a[^>]+href="https?:\/\/[^"\/]+\/genre\/([^"\/?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
        out.push({ slug: m[1].toLowerCase(), name: strip(m[2]) });
    }
    return out;
}

// Cache hasil pemeriksaan genre per komik (supaya tidak fetch berulang)
const genreCache = {};
async function assertAllowed(url, html) {
    let genres;
    if (html) {
        genres = parseGenres(html);
    } else {
        if (genreCache[url] !== undefined) genres = genreCache[url];
        else genres = parseGenres(await fetchText(url));
    }
    genreCache[url] = genres;
    if (isBlocked(genres.map(function (g) { return g.slug; }))) {
        throw new Error('Judul ini diblokir oleh ekstensi (genre tidak didukung).');
    }
}

// ---------- parser kartu daftar ----------
function parseCards(html) {
    const list = [];
    const seen = {};
    const chunks = html.split(/(?=<a href="[^"]+" class="card card-hover)/i);
    for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        if (c.indexOf('<a href=') !== 0) continue;
        const href = pick(/^<a href="([^"]+)"/i, c);
        if (!href || seen[href]) continue;
        const title = strip(pick(/<h3[^>]*>([\s\S]*?)<\/h3>/i, c))
            || strip(pick(/alt="Komik ([^"]*)"/i, c));
        if (!title) continue;
        const cover = absUrl(pick(/<img[^>]*\ssrc="([^"]+)"/i, c));
        seen[href] = true;
        list.push({
            id: absUrl(href),
            title: title,
            cover_url: cover,
            latest_chapter: '',
            rating: '-',
            views: '-',
        });
    }
    return list;
}

// ---------- kontrak KonMik ----------
var KonmikExtension = {

    // Katalog / pencarian / filter
    async getList(page, query, filters) {
        page = page || 1;
        filters = filters || {};
        let url;
        if (query && String(query).trim()) {
            url = BASE + '/search?q=' + encodeURIComponent(String(query).trim()) + (page > 1 ? '&page=' + page : '');
        } else {
            let path = '/manga';
            const type = String(filters.type || '').toLowerCase();
            const status = String(filters.status || '').toLowerCase();
            const genre = String(filters.genre || '').toLowerCase().trim().replace(/\s+/g, '-');
            if (type === 'novel') return { manga_list: [] };      // ekstensi ini khusus komik
            if (genre) {
                if (isBlocked([genre])) return { manga_list: [] };
                path = '/genre/' + encodeURIComponent(genre);
            } else if (type === 'manga' || type === 'manhwa' || type === 'manhua') {
                path = '/type/' + type;
            } else if (status === 'ongoing' || status === 'completed') {
                path = '/status/' + status;
            }
            url = BASE + path + (page > 1 ? '?page=' + page : '');
        }
        let html;
        try {
            html = await fetchText(url);
        } catch (e) {
            if (page > 1) return { manga_list: [] };
            throw e;
        }
        const cards = parseCards(html);
        if (cards.length === 0 && page === 1 && !(query && String(query).trim())) {
            throw new Error('Komikcast: daftar komik tidak ditemukan di halaman. ' + snippet(html));
        }
        return { manga_list: cards };
    },

    // Detail komik + daftar chapter (terbaru di atas)
    async getDetail(id) {
        const url = seriesUrl(id);
        const html = await fetchText(url);
        await assertAllowed(url, html);

        const h1 = pick(/<h1[^>]*>([\s\S]*?)<\/h1>/i, html);
        const title = strip(h1.replace(/<span[\s\S]*?<\/span>/gi, '')) || 'Tanpa Judul';

        let cover = pick(/<div class="aspect-\[2\/3\][^"]*"[^>]*>\s*<img[^>]*\ssrc="([^"]+)"/i, html)
            || pick(/property="og:image"[^>]*content="([^"]+)"/i, html)
            || pick(/content="([^"]+)"[^>]*property="og:image"/i, html);
        cover = absUrl(cover);

        let desc = strip(pick(/<h2[^>]*>\s*Sinopsis\s*<\/h2>\s*<div[^>]*>([\s\S]*?)<\/div>/i, html));
        if (!desc) desc = 'Tidak ada sinopsis.';

        const type = strip(pick(/<span class="pill pill-(?:manga|manhwa|manhua|novel)[^"]*">([\s\S]*?)<\/span>/i, html));
        const status = strip(pick(/<span class="pill pill-(?:ongoing|completed|hiatus)[^"]*">([\s\S]*?)<\/span>/i, html));
        const rating = pick(/badge-rating[^>]*>[^0-9]*([\d.]+)/i, html, '-');

        // pasangan <dt>/<dd>
        const info = {};
        const dre = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
        let dm;
        while ((dm = dre.exec(html)) !== null) info[strip(dm[1]).toLowerCase()] = strip(dm[2]);

        const genres = [];
        const gl = parseGenres(html);
        for (let i = 0; i < gl.length; i++) {
            if (gl[i].name && genres.indexOf(gl[i].name) < 0) genres.push(gl[i].name);
        }
        if (genres.length === 0 && type) genres.push(type);

        // --- chapter dari HTML ---
        const chMap = {};
        const chapters = [];
        const addChapter = function (href, numStr, label, date) {
            const full = absUrl(href);
            if (!full || chMap[full]) return;
            chMap[full] = true;
            chapters.push({
                id: full,
                title: label || ('Chapter ' + numStr),
                date: date || '-',
                _n: parseFloat(numStr),
            });
        };
        const cre = /<a(?=\s)[^>]*?\shref="(https?:\/\/[^"]+)"[^>]*class="chapter-list-item[^"]*"[^>]*>([\s\S]*?)<\/a>|<a(?=\s)[^>]*?class="chapter-list-item[^"]*"[^>]*?\shref="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        let cm;
        while ((cm = cre.exec(html)) !== null) {
            const tag = cm[0];
            const href = cm[1] || cm[3];
            const inner = cm[2] || cm[4] || '';
            const n = pick(/data-n="([^"]+)"/i, tag);
            const label = strip(pick(/class="chapter-list-item-num"[^>]*>([\s\S]*?)<\/span>/i, inner));
            const date = strip(pick(/class="chapter-list-item-time"[^>]*>([\s\S]*?)<\/span>/i, inner));
            const num = n || pick(/([\d.]+)\s*$/, label, '');
            addChapter(href, num, label, date);
        }

        // --- chapter tambahan dari API (untuk komik dengan banyak chapter) ---
        const total = parseInt(pick(/Daftar Chapter[\s\S]*?\((\d+)\)/i, html, '0'), 10) || 0;
        let pages = 1;
        const pre = /\\u0022page\\u0022:(\d+)/g;
        let pm;
        while ((pm = pre.exec(html)) !== null) pages = Math.max(pages, parseInt(pm[1], 10));
        if (chapters.length < total && pages >= 1) {
            const slug = slugOf(url);
            for (let p = 1; p <= Math.min(pages, 80); p++) {
                try {
                    const res = await fetch(BASE + '/api/v1/series/' + encodeURIComponent(slug) +
                        '/chapters?order=asc&per_page=100&page=' + p, {
                        headers: { 'User-Agent': HEADERS['User-Agent'], 'Referer': url, 'Accept': 'application/json' },
                    });
                    if (!res.ok) break;
                    const j = JSON.parse(await res.text());
                    const arr = (j && j.data) || [];
                    if (!arr.length) break;
                    for (let k = 0; k < arr.length; k++) {
                        const c = arr[k];
                        if (!c || !c.slug) continue;
                        const dt = String(c.published_at || c.created_at || c.updated_at || c.released_at || '').split('T')[0];
                        addChapter('/' + c.slug, String(c.number), 'Chapter ' + String(parseFloat(c.number)), dt);
                    }
                } catch (e) {
                    break;
                }
            }
        }

        chapters.sort(function (a, b) { return (isNaN(b._n) ? -1 : b._n) - (isNaN(a._n) ? -1 : a._n); });
        for (let i = 0; i < chapters.length; i++) delete chapters[i]._n;

        return {
            title: title,
            cover_url: cover,
            description: desc,
            author: info['author'] || 'Unknown',
            artist: info['artist'] || 'Unknown',
            rating: rating,
            views: info['views'] || '-',
            status: status || 'Ongoing',
            genres: genres,
            chapters: chapters,
        };
    },

    // Gambar halaman chapter
    async getChapterImages(chapterId) {
        const url = /^https?:\/\//i.test(chapterId) ? chapterId : BASE + '/' + String(chapterId).replace(/^\/+/, '');
        const html = await fetchText(url);

        // Pastikan komik induknya tidak bergenre terblokir
        const parent = pick(/<nav[\s\S]*?<a href="(https?:\/\/[^"]+)"[^>]*truncate[^>]*>/i, html);
        if (parent) await assertAllowed(parent.replace(/\/+$/, ''), null);

        // <img ... alt="Page N" ...> (muncul 2x: mode strip & mode halaman) -> urutkan, buang duplikat
        const found = [];
        const re = /<img[^>]*>/gi;
        let m;
        while ((m = re.exec(html)) !== null) {
            const tag = m[0];
            const alt = pick(/\balt="Page\s+(\d+)"/i, tag);
            if (!alt) continue;
            const src = pick(/\ssrc="([^"]+)"/i, tag);
            if (src) found.push({ n: parseInt(alt, 10), u: absUrl(src) });
        }
        found.sort(function (a, b) { return a.n - b.n; });
        const images = [];
        const seen = {};
        for (let i = 0; i < found.length; i++) {
            if (!seen[found[i].u]) { seen[found[i].u] = true; images.push(found[i].u); }
        }
        return images;
    },
};
