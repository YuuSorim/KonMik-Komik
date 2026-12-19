// ID: ext_komikstation
// NAME: KomikStation (ID)
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #FF5500
// ICON: https://komikstation.org/wp-content/uploads/2019/07/cropped-Favicon-1-300x300.png
// REFERER: https://komikstation.org/

const BASE = 'https://komikstation.org';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Referer': 'https://komikstation.org/',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8'
};

async function fetchHtml(url) {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
}

function decodeEntities(str) {
    if (!str) return '';
    return str
        .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
        .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); })
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ');
}

function cleanText(str) {
    if (!str) return '';
    return decodeEntities(str.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function absUrl(u) {
    if (!u) return '';
    u = decodeEntities(u).trim();
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.indexOf('/') === 0) return BASE + u;
    return u;
}

function firstMatch(regex, str, def) {
    const m = str.match(regex);
    return m && m[1] !== undefined ? m[1] : (def === undefined ? '' : def);
}

// Ambil URL gambar dari tag <img> (mendukung lazy-load)
function imgSrc(tag) {
    const m = tag.match(/\s(?:data-src|data-lazy-src|data-original)=["']([^"']+)["']/i)
        || tag.match(/\ssrc=["']([^"']+)["']/i);
    let u = m ? absUrl(m[1]) : '';
    if (u.indexOf('data:') === 0) {
        const m2 = tag.match(/\s(?:data-src|data-lazy-src|data-original)=["']([^"']+)["']/i);
        u = m2 ? absUrl(m2[1]) : '';
    }
    return u;
}

// Cari nilai field di halaman detail (Penulis, Ilustrator, dll.)
function detailField(html, labels) {
    for (let i = 0; i < labels.length; i++) {
        const l = labels[i];
        let m = html.match(new RegExp('<b>\\s*' + l + '\\s*</b>\\s*<span[^>]*>([\\s\\S]*?)</span>', 'i'));
        if (!m) m = html.match(new RegExp('<b>\\s*' + l + '\\s*</b>\\s*([^<]+)', 'i'));
        if (!m) m = html.match(new RegExp('>\\s*' + l + '\\s*<i>([\\s\\S]*?)</i>', 'i'));
        if (!m) m = html.match(new RegExp('<div class=["\']imptdt["\']>\\s*' + l + '\\s*(?:<[^>]+>\\s*)*([^<]+)', 'i'));
        if (m) {
            const v = cleanText(m[1]);
            if (v && v !== '-') return v;
        }
    }
    return '';
}

function parseCards(html) {
    const list = [];
    const seen = {};
    const chunks = html.split(/<div class=["']bsx["'][^>]*>/i);
    for (let i = 1; i < chunks.length; i++) {
        const chunk = chunks[i].split(/<\/a>\s*<\/div>/i)[0] + '</a>';

        const href = firstMatch(/<a[^>]+href=["']([^"']+)["']/i, chunk);
        if (!href || href.indexOf('/manga/') === -1) continue;
        const url = absUrl(href);
        if (seen[url]) continue;

        let title = cleanText(firstMatch(/class=["']tt["'][^>]*>([\s\S]*?)<\/div>/i, chunk));
        if (!title) title = cleanText(firstMatch(/<a[^>]+title=["']([^"']+)["']/i, chunk));
        if (!title) continue;

        const imgTag = firstMatch(/(<img[^>]+>)/i, chunk);
        const cover = imgTag ? imgSrc(imgTag) : '';

        const latest = cleanText(firstMatch(/class=["']epxs["'][^>]*>([\s\S]*?)<\/div>/i, chunk));
        const rating = cleanText(firstMatch(/class=["']numscore["'][^>]*>([\s\S]*?)<\/div>/i, chunk)) || '-';

        seen[url] = true;
        list.push({
            id: url,
            title: title,
            cover_url: cover,
            latest_chapter: latest,
            rating: rating,
            views: '-'
        });
    }
    return list;
}

var KonmikExtension = {
    async getList(page, query, filters) {
        page = page || 1;
        let url;
        if (query && query.trim().length > 0) {
            const q = encodeURIComponent(query.trim());
            url = page > 1
                ? BASE + '/page/' + page + '/?s=' + q
                : BASE + '/?s=' + q;
        } else {
            const sort = filters && filters.sort ? filters.sort : 'latest';
            const order = sort === 'popular' ? 'popular' : 'update';
            url = BASE + '/manga/?page=' + page + '&order=' + order;
        }

        let html;
        try {
            html = await fetchHtml(url);
        } catch (e) {
            // Halaman di luar jangkauan (404) berarti sudah habis
            if (page > 1) return { manga_list: [] };
            throw e;
        }
        return { manga_list: parseCards(html) };
    },

    async getDetail(slug) {
        const url = slug.indexOf('http') === 0 ? slug : BASE + '/manga/' + slug.replace(/^\/+|\/+$/g, '') + '/';
        const html = await fetchHtml(url);

        let title = cleanText(firstMatch(/<h1[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i, html))
            || cleanText(firstMatch(/<h1[^>]*>([\s\S]*?)<\/h1>/i, html))
            || 'Tanpa Judul';
        title = title.replace(/\s+Bahasa Indonesia$/i, '').trim();

        let cover = '';
        const thumbBlock = firstMatch(/<div class=["']thumb["'][^>]*>([\s\S]*?)<\/div>/i, html);
        if (thumbBlock) {
            const t = firstMatch(/(<img[^>]+>)/i, thumbBlock);
            if (t) cover = imgSrc(t);
        }
        if (!cover) {
            cover = absUrl(
                firstMatch(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i, html) ||
                firstMatch(/content=["']([^"']+)["'][^>]*property=["']og:image["']/i, html)
            );
        }

        let desc = firstMatch(/<div class=["'][^"']*entry-content-single[^"']*["'][^>]*>([\s\S]*?)<\/div>/i, html);
        desc = decodeEntities(
            desc.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
        ).replace(/\n{3,}/g, '\n\n').trim();
        if (!desc) desc = 'Tidak ada sinopsis.';

        const author = detailField(html, ['Penulis', 'Author', 'Pengarang']);
        const artist = detailField(html, ['Ilustrator', 'Artist']);
        const rating = cleanText(firstMatch(/itemprop=["']ratingValue["'][^>]*>([\s\S]*?)<\//i, html)) || '-';

        // Genre: hanya dari blok detail, bukan dari sidebar
        const genres = [];
        let genreBlock = firstMatch(/<span class=["']mgen["'][^>]*>([\s\S]*?)<\/span>/i, html);
        if (!genreBlock) genreBlock = firstMatch(/<b>\s*Genre\s*<\/b>([\s\S]*?)<\/div>/i, html);
        const gRegex = /<a[^>]+href=["'][^"']*\/genres\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
        let g;
        while ((g = gRegex.exec(genreBlock)) !== null) {
            const name = cleanText(g[1]);
            if (name && genres.indexOf(name) === -1) genres.push(name);
        }

        // Daftar chapter (urutan situs: terbaru -> terlama)
        let listStart = html.indexOf('id="chapterlist"');
        if (listStart === -1) listStart = html.indexOf("id='chapterlist'");
        let listHtml = listStart === -1 ? html : html.substring(listStart);
        const listEnd = listHtml.indexOf('</ul>');
        if (listStart !== -1 && listEnd !== -1) listHtml = listHtml.substring(0, listEnd);

        const chapters = [];
        const seen = {};
        const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
        let li;
        while ((li = liRegex.exec(listHtml)) !== null) {
            const block = li[1];
            const a = block.match(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
            if (!a) continue;
            const chUrl = absUrl(a[1]);
            if (chUrl.indexOf('/manga/') !== -1 || chUrl.indexOf('klikcdn.com') !== -1) continue;
            if (seen[chUrl]) continue;
            seen[chUrl] = true;

            let chTitle = cleanText(firstMatch(/class=["']chapternum["'][^>]*>([\s\S]*?)<\/span>/i, a[2]));
            if (!chTitle) chTitle = cleanText(a[2]).replace(/\s+\w+\s\d{1,2},\s\d{4}$/, '');
            const chDate = cleanText(firstMatch(/class=["']chapterdate["'][^>]*>([\s\S]*?)<\/span>/i, a[2]));

            chapters.push({
                id: chUrl,
                title: chTitle || 'Chapter',
                endpoint: chUrl,
                date: chDate || '-'
            });
        }

        return {
            title: title,
            cover_url: cover,
            description: desc,
            author: author || 'Unknown',
            artist: artist || author || 'Unknown',
            rating: rating,
            views: '-',
            genres: genres.length ? genres : ['Komik'],
            chapters: chapters
        };
    },

    async getChapterImages(endpoint) {
        const url = endpoint.indexOf('http') === 0 ? endpoint : BASE + '/' + endpoint.replace(/^\/+/, '');
        const html = await fetchHtml(url);
        const images = [];
        const seen = {};

        function push(u) {
            u = absUrl(String(u).replace(/\\\//g, '/'));
            if (!u || u.indexOf('data:') === 0) return;
            if (seen[u]) return;
            seen[u] = true;
            images.push(u);
        }

        // 1) Data pembaca bawaan tema (ts_reader.run({... "images":[...] }))
        const tsMatch = html.match(/ts_reader\.run\((\{[\s\S]*?\})\)\s*;?\s*<\/script>/i);
        if (tsMatch) {
            try {
                const data = JSON.parse(tsMatch[1]);
                if (data.sources && data.sources.length) {
                    const arr = data.sources[0].images || [];
                    for (let i = 0; i < arr.length; i++) push(arr[i]);
                }
            } catch (e) { /* lanjut ke fallback */ }
        }
        if (images.length === 0) {
            const arrMatch = html.match(/"images"\s*:\s*(\[[\s\S]*?\])/i);
            if (arrMatch) {
                try {
                    const arr = JSON.parse(arrMatch[1]);
                    for (let i = 0; i < arr.length; i++) push(arr[i]);
                } catch (e) { /* lanjut ke fallback */ }
            }
        }

        // 2) Fallback: tag <img> di dalam area baca
        if (images.length === 0) {
            let start = html.indexOf('id="readerarea"');
            if (start === -1) start = html.indexOf("id='readerarea'");
            let area = start === -1 ? html : html.substring(start);
            const endIdx = area.search(/class=["']chnav|id=["']chapter-comments|class=["']bixbox/i);
            if (endIdx > 0) area = area.substring(0, endIdx);

            const imgRegex = /<img[^>]+>/gi;
            let m;
            while ((m = imgRegex.exec(area)) !== null) {
                const src = imgSrc(m[0]);
                if (!src) continue;
                // Abaikan banner iklan, logo, dan pelacak
                if (/histats|\/wp-content\/themes\/|klikcdn\.com\/wp-content|logo|banner/i.test(src)) continue;
                push(src);
            }
        }

        return images;
    }
};
