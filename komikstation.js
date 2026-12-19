// ID: ext_komikstation
// NAME: KomikStation (ID)
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #FF5500
// ICON: https://komikstation.org/wp-content/uploads/2019/07/cropped-Favicon-1-300x300.png
// REFERER: https://komikstation.org/

// Situs WordPress dengan tema MangaStream (manga, manhua, manhwa berbahasa Indonesia).
// Semua data dibaca dari HTML memakai RegExp (tanpa JSON.parse, tanpa DOM).

const BASE = 'https://komikstation.org';

const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': BASE + '/',
};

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
    if (!res.ok) throw new Error('HTTP ' + res.status + ' - ' + url + (res.status === 403 || res.status === 503 ? ' (kemungkinan tantangan Cloudflare)' : ''));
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

function attr(tag, name) {
    const m = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'));
    return m ? (m[1] !== undefined ? m[1] : m[2]) : '';
}

function absUrl(url) {
    if (!url) return '';
    url = url.replace(/&amp;/g, '&');
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (url.indexOf('http') === 0) return url;
    return BASE + (url.charAt(0) === '/' ? '' : '/') + url;
}

// Potong HTML dari penanda awal sampai penanda akhir (kalau tidak ketemu, pakai seluruhnya)
function section(html, startMark, endMark) {
    let s = startMark ? html.indexOf(startMark) : 0;
    if (s < 0) s = 0;
    let e = endMark ? html.indexOf(endMark, s) : -1;
    if (e < 0) e = html.length;
    return html.slice(s, e);
}

// Kartu komik: <div class="bsx"><a href title> <img> ... <div class="tt">Judul</div> <div class="epxs">Chapter N</div> <div class="numscore">7.0</div>
function parseCards(html) {
    const out = [];
    const seen = {};
    const parts = html.split('<div class="bsx">');
    for (let i = 1; i < parts.length; i++) {
        const block = parts[i];
        const aTag = block.match(/<a\s[^>]*>/);
        if (!aTag) continue;
        const url = attr(aTag[0], 'href');
        if (!url || seen[url] || url.indexOf('/manga/') < 0) continue;
        seen[url] = true;
        const imgTag = block.match(/<img\s[^>]*>/);
        let src = '';
        if (imgTag) src = attr(imgTag[0], 'data-src') || attr(imgTag[0], 'data-lazy-src') || attr(imgTag[0], 'src');
        const ch = block.match(/<div class="epxs">([\s\S]*?)<\/div>/);
        const sc = block.match(/<div class="numscore">([\s\S]*?)<\/div>/);
        const tt = block.match(/<div class="tt">([\s\S]*?)<\/div>/);
        out.push({
            id: absUrl(url),
            title: decode(tt ? tt[1] : '') || decode(attr(aTag[0], 'title')),
            cover_url: absUrl(src),
            latest_chapter: ch ? decode(ch[1]) : '',
            rating: sc ? decode(sc[1]) : '-',
            views: '-',
        });
    }
    return out;
}

function cardsFrom(html) {
    let cards = parseCards(section(html, 'class="listupd"', 'class="pagination"'));
    if (!cards.length) cards = parseCards(html);
    return cards;
}

function emptyError(html, url) {
    if (/Just a moment|Checking your browser|cf-browser-verification|challenge-platform/i.test(html)) {
        return new Error('Situs memakai tantangan Cloudflare dan memblokir app (halaman "Just a moment..."): ' + url);
    }
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    return new Error('Tidak ada komik. URL: ' + url + ' | panjang ' + html.length +
        ' | title: ' + (t ? decode(t[1]).slice(0, 80) : '-') + ' | isi: ' + decode(body).slice(0, 100));
}

// Gambar yang bukan halaman komik (iklan, logo situs)
function isPage(u) {
    return !/IKLAN|banner|klikcdn|logo|\/ads?\//i.test(u);
}

var KonmikExtension = {
    async getList(page, query, filters) {
        page = parseInt(page, 10) || 1;
        const q = query ? String(query).trim() : '';
        const sort = filters && filters.sort ? filters.sort : 'latest';
        let url;

        if (q) {
            // Pencarian: /?s=kata  (halaman berikut: /page/N/?s=kata)
            url = (page > 1 ? BASE + '/page/' + page + '/' : BASE + '/') + '?s=' + encodeURIComponent(q);
        } else if (filters && filters.genre) {
            url = BASE + '/genres/' + encodeURIComponent(String(filters.genre).trim()) + '/' + (page > 1 ? 'page/' + page + '/' : '');
        } else {
            // Pustaka: /manga/?page=N&order=update|popular
            url = BASE + '/manga/?page=' + page + '&order=' + (sort === 'popular' ? 'popular' : 'update');
        }

        const html = await fetchHtml(url);
        const cards = cardsFrom(html);
        if (!cards.length && page === 1 && !/Nothing Found|tidak ditemukan|No results/i.test(html)) throw emptyError(html, url);
        return { manga_list: cards };
    },

    async getDetail(slug) {
        let url = String(slug);
        if (url.indexOf('http') !== 0) url = BASE + '/manga/' + url.replace(/^\/?manga\//, '').replace(/\/$/, '') + '/';
        const html = await fetchHtml(url);

        const t = html.match(/<h1[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const title = t ? decode(t[1]) : 'Tanpa Judul';

        const thumb = section(html, 'class="thumb"', '</div>');
        const ti = thumb.match(/<img\s[^>]*>/);
        let cover = ti ? (attr(ti[0], 'data-src') || attr(ti[0], 'src')) : '';
        if (!cover) {
            const og = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/);
            cover = og ? og[1] : '';
        }

        let desc = '';
        const d = html.match(/<div class="entry-content entry-content-single"[^>]*>([\s\S]*?)<\/div>/);
        if (d) desc = decode(d[1].replace(/<\/p>/g, ' @@P@@ ')).replace(/( ?@@P@@ ?)+/g, '\n\n').trim();
        if (!desc) {
            const md = html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/);
            desc = md ? decode(md[1]) : 'Tidak ada deskripsi.';
        }

        // Info tambahan: gaya baru (<div class="imptdt">Status <i>..</i>) atau tabel lama (<td>Status</td><td>..</td>)
        const info = (label) => {
            const a = html.match(new RegExp('<div class="imptdt">\\s*' + label + '\\s*<i>([\\s\\S]*?)</i>', 'i'));
            if (a && decode(a[1])) return decode(a[1]);
            const b = html.match(new RegExp('<td[^>]*>\\s*' + label + '\\s*</td>\\s*<td[^>]*>([\\s\\S]*?)</td>', 'i'));
            if (b && decode(b[1])) return decode(b[1]);
            const c = html.match(new RegExp('<b>\\s*' + label + '\\s*</b>\\s*<span>([\\s\\S]*?)</span>', 'i'));
            return c ? decode(c[1]) : '';
        };
        const status = info('(?:Status)');
        const alt = html.match(/<(?:span|div)[^>]*class="alter"[^>]*>([\s\S]*?)<\/(?:span|div)>/);
        if (alt && decode(alt[1])) desc += '\n\nAlternatif: ' + decode(alt[1]);
        if (status) desc += '\nStatus: ' + status;

        const author = info('(?:Author|Pengarang|Penulis)');
        const artist = info('(?:Artist|Ilustrator)');

        const genres = [];
        let gblock = '';
        if (html.indexOf('class="mgen"') >= 0) gblock = section(html, 'class="mgen"', '</span>');
        else if (html.indexOf('class="seriestugenre"') >= 0) gblock = section(html, 'class="seriestugenre"', '</div>');
        const gre = /<a [^>]*rel="tag"[^>]*>([^<]+)<\/a>|<a [^>]*\/genres\/[^>]*>([^<]+)<\/a>/g;
        let gm;
        while ((gm = gre.exec(gblock)) !== null) {
            const g = decode(gm[1] || gm[2]);
            if (g && genres.indexOf(g) === -1) genres.push(g);
        }

        const rt = html.match(/itemprop="ratingValue"[^>]*>\s*([\d.]+)\s*</) || html.match(/<div class="num"[^>]*>\s*([\d.]+)\s*</);

        // Daftar chapter: <div id="chapterlist"> ... <div class="eph-num"><a href><span class="chapternum"> ... <span class="chapterdate">
        const chapters = [];
        const seen = {};
        const clist = section(html, 'id="chapterlist"', '</ul>');
        const cre = /<div class="eph-num">\s*<a href="([^"]+)"[^>]*>\s*<span class="chapternum">([\s\S]*?)<\/span>\s*(?:<span class="chapterdate">([\s\S]*?)<\/span>)?/g;
        let cm;
        while ((cm = cre.exec(clist)) !== null) {
            const href = absUrl(cm[1]);
            if (seen[href]) continue;
            seen[href] = true;
            chapters.push({
                id: href,
                title: decode(cm[2]) || 'Chapter',
                endpoint: href,
                date: cm[3] ? (decode(cm[3]) || '-') : '-',
            });
        }

        // KonMik menampilkan chapter terbaru di atas; balik kalau situs mengurutkan dari yang terlama
        if (chapters.length > 1) {
            const num = c => { const m = String(c.title).match(/(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : null; };
            const a = num(chapters[0]);
            const b = num(chapters[chapters.length - 1]);
            if (a !== null && b !== null && a < b) chapters.reverse();
        }

        return {
            title: title,
            cover_url: absUrl(cover),
            description: desc,
            author: author || 'Unknown',
            artist: artist || author || 'Unknown',
            rating: rt ? rt[1] : '-',
            views: '-',
            genres: genres.length ? genres : ['Manga'],
            chapters: chapters,
        };
    },

    async getChapterImages(url) {
        const html = await fetchHtml(String(url).indexOf('http') === 0 ? url : absUrl(url));
        const images = [];

        // 1) Data pembaca: ts_reader.run({... "images":["https:\/\/...jpg", ...] ...})
        const tr = html.indexOf('ts_reader.run');
        if (tr >= 0) {
            const k = html.indexOf('"images"', tr);
            const open = k >= 0 ? html.indexOf('[', k) : -1;
            if (open >= 0) {
                let inStr = false;
                let end = -1;
                for (let i = open + 1; i < html.length; i++) {
                    const ch = html.charAt(i);
                    if (inStr) {
                        if (ch === '\\') i++;
                        else if (ch === '"') inStr = false;
                    } else if (ch === '"') {
                        inStr = true;
                    } else if (ch === ']') {
                        end = i;
                        break;
                    }
                }
                if (end > 0) {
                    const body = html.slice(open + 1, end);
                    const re = /"((?:[^"\\]|\\.)*)"/g;
                    let m;
                    while ((m = re.exec(body)) !== null) {
                        const u = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
                        if (/^https?:\/\//.test(u) && isPage(u)) images.push(u);
                    }
                }
            }
        }
        if (images.length) return images;

        // 2) Cadangan: <img> di dalam #readerarea
        const area = section(html, 'id="readerarea"', 'class="chnav');
        const ire = /<img\s[^>]*>/g;
        let im;
        while ((im = ire.exec(area)) !== null) {
            const src = attr(im[0], 'data-src') || attr(im[0], 'data-lazy-src') || attr(im[0], 'src');
            if (/^https?:\/\//.test(src) && isPage(src) && images.indexOf(src) === -1) images.push(src);
        }
        if (!images.length) throw new Error('Gambar chapter tidak ditemukan: ' + url);
        return images;
    },
};
