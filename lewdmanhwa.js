// ID: ext_lewdmanhwa
// NAME: LewdManhwa (EN)
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #E11D48
// ICON: https://www.google.com/s2/favicons?domain=lewdmanhwa.com&sz=64
// REFERER: https://lewdmanhwa.com/

// Situs manhwa dewasa (18+) berbahasa Inggris, dibangun dengan Next.js (HTML sudah berisi data).
// Semua data dibaca dari HTML memakai RegExp (tanpa JSON.parse, tanpa DOM).

const BASE = 'https://lewdmanhwa.com';

const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
    'Referer': BASE + '/',
};

let lastStatus = 0;

// Batas waktu supaya app menampilkan pesan error, bukan loading tanpa akhir
function withTimeout(promise, ms, label) {
    if (typeof setTimeout !== 'function') return promise;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timeout ' + Math.round(ms / 1000) + ' detik: ' + label)), ms);
        promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
    });
}

async function fetchHtml(url) {
    const res = await withTimeout(fetch(url, { headers }), 40000, url);
    lastStatus = res.status;
    if (!res.ok) throw new Error('HTTP ' + res.status + ' - ' + url + (res.status === 403 || res.status === 503 ? ' (kemungkinan diblokir/tantangan Cloudflare)' : ''));
    return await withTimeout(res.text(), 40000, url);
}

function decode(str) {
    if (!str) return '';
    return str
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(parseInt(n, 10)))
        .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function abs(url) {
    if (!url) return '';
    url = url.replace(/&amp;/g, '&');
    if (url.indexOf('http') === 0) return url;
    return BASE + (url.charAt(0) === '/' ? '' : '/') + url;
}

// Nomor halaman terbesar yang muncul di tautan paginasi (…&page=131)
function maxPageOf(html) {
    let max = 1;
    const re = /[?&;]page=(\d+)/g;
    let m;
    while ((m = re.exec(html)) !== null) {
        const n = parseInt(m[1], 10);
        if (n > max) max = n;
    }
    return max;
}

function chapterNum(block) {
    const m = block.match(/\/chapter\/[^"]*"[^>]*>[\s\S]*?Ch\.\s*(?:<!--\s*-->)?\s*([0-9][0-9.]*)/);
    return m ? m[1] : '';
}

// Kartu di halaman katalog: <a aria-label="Judul" href="/webtoon/slug"></a> lalu <img src=cover>
function parseGrid(html) {
    const out = [];
    const seen = {};
    const re = /<a\s[^>]*aria-label="([^"]*)"[^>]*href="(\/webtoon\/[^"\/?#]+)"[^>]*><\/a>/g;
    const marks = [];
    let m;
    while ((m = re.exec(html)) !== null) marks.push({ title: m[1], path: m[2], start: m.index });
    for (let i = 0; i < marks.length; i++) {
        const mk = marks[i];
        if (seen[mk.path]) continue;
        seen[mk.path] = true;
        const end = i + 1 < marks.length ? marks[i + 1].start : mk.start + 6000;
        const block = html.slice(mk.start, end);
        const img = block.match(/<img\s[^>]*?src="([^"]+)"/);
        const ch = chapterNum(block);
        out.push({
            id: BASE + mk.path,
            title: decode(mk.title),
            cover_url: abs(img ? img[1] : ''),
            latest_chapter: ch ? 'Ch. ' + ch : '',
            rating: '-',
            views: '-',
        });
    }
    return out;
}

// Hasil pencarian: <article> berisi cover, judul, "CH.<!-- -->35" dan rating
function parseSearch(html) {
    const out = [];
    const seen = {};
    const parts = html.split('<article');
    for (let i = 1; i < parts.length; i++) {
        const block = parts[i].split('</article>')[0];
        const link = block.match(/href="(\/webtoon\/[^"\/?#]+)"/);
        if (!link || seen[link[1]]) continue;
        seen[link[1]] = true;
        const img = block.match(/<img\s[^>]*?src="([^"]+)"[^>]*?alt="([^"]*)"/);
        const name = block.match(/href="\/webtoon\/[^"\/?#]+"[^>]*>([^<]+)<\/a>/);
        const ch = block.match(/CH\.\s*(?:<!--\s*-->)?\s*([0-9][0-9.]*)/);
        out.push({
            id: BASE + link[1],
            title: decode(name ? name[1] : (img ? img[2] : '')),
            cover_url: abs(img ? img[1] : ''),
            latest_chapter: ch ? 'Ch. ' + ch[1] : '',
            rating: '-',
            views: '-',
        });
    }
    return out;
}

function emptyError(html, url) {
    if (/Just a moment|Checking your browser|cf-browser-verification|challenge-platform/i.test(html)) {
        return new Error('Situs memakai tantangan Cloudflare dan memblokir app (halaman "Just a moment..."): ' + url);
    }
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    // Tampilkan isi mentah (maks 200 karakter) supaya jelas apa yang dibalas server
    const raw = html.replace(/\s+/g, ' ').slice(0, 200);
    return new Error('Tidak ada komik. HTTP ' + lastStatus + ' | URL: ' + url + ' | panjang ' + html.length +
        ' | title: ' + (t ? decode(t[1]).slice(0, 80) : '-') + ' | isi: ' + raw);
}

var KonmikExtension = {
    async getList(page, query, filters) {
        page = parseInt(page, 10) || 1;
        const q = query ? String(query).trim() : '';
        const sort = filters && filters.sort ? filters.sort : 'popular';

        // Pencarian: /search?q=kata&page=N
        if (q) {
            const url = BASE + '/search?q=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : '');
            const html = await fetchHtml(url);
            if (page > 1 && page > maxPageOf(html)) return { manga_list: [] };
            const items = parseSearch(html);
            if (!items.length && page === 1 && html.indexOf('<article') < 0 && !/no results|nothing found|0 results/i.test(html)) {
                throw emptyError(html, url);
            }
            return { manga_list: items };
        }

        // Katalog: /webtoons?sort=popular|latest&page=N  (opsional: &genres=slug)
        let url = BASE + '/webtoons?sort=' + (sort === 'latest' ? 'latest' : 'popular');
        if (filters && filters.genre) url += '&genres=' + encodeURIComponent(String(filters.genre).trim());
        if (page > 1) url += '&page=' + page;
        const html = await fetchHtml(url);
        if (page > 1 && page > maxPageOf(html)) return { manga_list: [] };
        const items = parseGrid(html);
        if (!items.length && page === 1) throw emptyError(html, url);
        return { manga_list: items };
    },

    async getDetail(slug) {
        let url = String(slug);
        if (url.indexOf('http') !== 0) url = BASE + '/webtoon/' + url.replace(/^\/?webtoon\//, '');
        const html = await fetchHtml(url);

        const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const title = h1 ? decode(h1[1]) : 'Untitled';

        let cover = '';
        const og = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/) ||
                   html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/);
        if (og) cover = abs(og[1]);

        let desc = '';
        const sy = html.match(/Synopsis<\/h2>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/);
        if (sy) desc = decode(sy[1]);
        if (!desc) {
            const md = html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/);
            desc = md ? decode(md[1]) : 'No description.';
        }

        const authors = [];
        const are = /<a href="\/author\/[^"]+"[^>]*><span[^>]*>([^<]+)<\/span><\/a>/g;
        let am;
        while ((am = are.exec(html)) !== null) {
            const a = decode(am[1]);
            if (a && authors.indexOf(a) === -1) authors.push(a);
        }

        const genres = [];
        const gre = /<a href="\/genre\/[^"]+"[^>]*><span[^>]*>([^<]+)<\/span><\/a>/g;
        let gm;
        while ((gm = gre.exec(html)) !== null && genres.length < 12) {
            const g = decode(gm[1]);
            if (g && g !== 'Webtoons' && genres.indexOf(g) === -1) genres.push(g);
        }

        const st = html.match(/>\s*(Ongoing|Completed|Hiatus|Dropped|Cancelled)\s*<\/span>/i);
        if (st) desc += '\n\nStatus: ' + st[1];

        // Baris chapter: <a data-ed-row href="/webtoon/slug/chapter/14"> ... Ch. <!-- -->14 ... 126p
        const chapters = [];
        const seen = {};
        const cre = /<a\s[^>]*data-ed-row[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        let cm;
        while ((cm = cre.exec(html)) !== null) {
            const href = abs(cm[1]);
            if (seen[href]) continue;
            seen[href] = true;
            const num = cm[2].match(/Ch\.\s*(?:<!--\s*-->)?\s*([0-9][0-9.]*)/);
            chapters.push({
                id: href,
                title: num ? 'Chapter ' + num[1] : (decode(cm[2]).split(' ').slice(0, 3).join(' ') || 'Chapter'),
                endpoint: href,
                date: '-',
            });
        }

        return {
            title: title,
            cover_url: cover,
            description: desc,
            author: authors.join(', ') || 'Unknown',
            artist: authors.join(', ') || 'Unknown',
            rating: '-',
            views: '-',
            genres: genres.length ? genres : ['Adult'],
            chapters: chapters,
        };
    },

    async getChapterImages(url) {
        const html = await fetchHtml(String(url).indexOf('http') === 0 ? url : BASE + url);

        // Daftar lengkap halaman ada di data halaman: chapters/<komikId>/<chapterId>/001.webp ...
        const re = /chapters\/(\d+)\/(\d+)\/([0-9A-Za-z_-]+\.(?:webp|jpg|jpeg|png|avif|gif))/g;
        const groups = {};
        let m;
        while ((m = re.exec(html)) !== null) {
            const key = m[1] + '/' + m[2];
            if (!groups[key]) groups[key] = {};
            groups[key][m[3]] = true;
        }
        // Pilih folder chapter yang paling banyak halamannya (abaikan chapter lain yang ikut dimuat di muka)
        let best = '';
        let bestCount = 0;
        for (const key in groups) {
            const n = Object.keys(groups[key]).length;
            if (n > bestCount) { best = key; bestCount = n; }
        }
        if (!best) throw emptyError(html, url);

        const num = f => { const x = f.match(/^(\d+)/); return x ? parseInt(x[1], 10) : 0; };
        const files = Object.keys(groups[best]).sort((a, b) => num(a) - num(b) || (a < b ? -1 : 1));
        return files.map(f => BASE + '/uploads/chapters/' + best + '/' + f);
    },
};
