// ID: ext_mgkomik
// NAME: MGKomik (ID)
// TYPE: comic
// VERSION: 1.0.2
// COLOR: #7C4DFF
// ICON: https://one.mgkomik.to/wp-content/uploads/2021/04/cropped-Retina-Logo-e1667188792992-1-192x192.png
// REFERER: https://one.mgkomik.to/

// Semua kode dibungkus IIFE agar tidak bentrok dengan variabel global ekstensi lain.
var KonmikExtension = (function () {

const BASE = 'https://one.mgkomik.to';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Referer': 'https://one.mgkomik.to/',
};

async function fetchHtml(url) {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
}

function decodeEntities(s) {
    return (s || '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;|&#x27;|&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/&hellip;/g, '...');
}

function clean(s) {
    return decodeEntities((s || '').replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function cleanKeepLines(s) {
    return decodeEntities(
        (s || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/p>/gi, '\n\n')
            .replace(/<[^>]+>/g, '')
    ).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function absUrl(u) {
    u = decodeEntities(u || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith('//')) return 'https:' + u;
    return BASE + (u.startsWith('/') ? '' : '/') + u;
}

// Ambil slug dari "slug", "/komik/slug/", atau URL penuh
function toSlug(id) {
    const m = String(id || '').match(/\/komik\/([^\/?#]+)/);
    return m ? m[1] : String(id || '').replace(/^\/+|\/+$/g, '');
}

function attr(tag, name) {
    const m = tag.match(new RegExp('\\b' + name + '=["\']([^"\']*)["\']', 'i'));
    return m ? decodeEntities(m[1]) : '';
}

// Kartu komik: <article class="card" data-slug="..."> ... </article>
function parseCards(html) {
    const items = [];
    const seen = {};
    const re = /<article class="card"[^>]*data-slug="([^"]+)"[^>]*>([\s\S]*?)<\/article>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
        const slug = m[1];
        if (seen[slug]) continue;
        seen[slug] = true;
        const block = m[2];

        let title = '';
        const tt = block.match(/class="card-title"[^>]*title="([^"]*)"/i);
        if (tt) title = decodeEntities(tt[1]);
        if (!title) {
            const ta = block.match(/class="card-title"[^>]*>([\s\S]*?)<\/h3>/i);
            if (ta) title = clean(ta[1]);
        }
        if (!title) title = slug.replace(/-/g, ' ');

        let cover = '';
        const cv = block.match(/<a class="card-cover"[\s\S]*?<img\b[^>]*>/i);
        if (cv) {
            const imgTag = cv[0].match(/<img\b[^>]*>/i)[0];
            cover = attr(imgTag, 'data-src') || attr(imgTag, 'src');
        }

        const ch = block.match(/class="ch-pill"[^>]*>([\s\S]*?)<\/span>/i);

        // card-meta: [tipe] [status] [N ch] [views]
        let views = '-';
        const meta = block.match(/class="card-meta"[^>]*>([\s\S]*?)<\/div>/i);
        if (meta) {
            const spans = [];
            const sp = /<span[^>]*>([\s\S]*?)<\/span>/gi;
            let s;
            while ((s = sp.exec(meta[1])) !== null) {
                const t = clean(s[1]);
                if (t) spans.push(t);
            }
            const v = spans[spans.length - 1];
            if (v && /\d/.test(v) && !/\bch\b/i.test(v)) views = v;
        }

        items.push({
            id: slug,
            title: title,
            cover_url: absUrl(cover),
            latest_chapter: ch ? clean(ch[1]) : '',
            rating: '-',
            views: views
        });
    }
    return items;
}

function infoValue(html, label) {
    const re = new RegExp('<dt>(?:(?!<\\/dt>)[\\s\\S])*?' + label + '\\s*<\\/dt>\\s*<dd>([\\s\\S]*?)<\\/dd>', 'i');
    const m = html.match(re);
    return m ? clean(m[1]) : '';
}

return {
    async getList(page, query, filters) {
        // VERSI DEBUG: kalau gagal/kosong, penyebabnya tampil sebagai judul komik di katalog
        try {
            page = page || 1;
            const sort = filters && filters.sort ? filters.sort : 'latest';
            const params = [];

            if (query && query.trim().length > 0) {
                params.push('q=' + encodeURIComponent(query.trim()));
            } else {
                params.push('order=' + (sort === 'popular' ? 'trending' : 'latest'));
            }
            if (page > 1) params.push('page=' + page);

            const url = BASE + '/search/?' + params.join('&');
            const res = await fetch(url, { headers: HEADERS });
            const html = await res.text();
            let items = parseCards(html);

            if (items.length === 0 && page === 1 && !(query && query.trim())) {
                items = parseCards(await fetchHtml(BASE + '/'));
            }
            if (items.length === 0) {
                return { manga_list: [{
                    id: 'debug',
                    title: 'DEBUG status=' + res.status + ' panjang=' + html.length + ' awal=' + html.substring(0, 80).replace(/\s+/g, ' '),
                    cover_url: '', latest_chapter: '', rating: '-', views: '-'
                }] };
            }
            return { manga_list: items };
        } catch (e) {
            return { manga_list: [{
                id: 'debug',
                title: 'ERROR: ' + String(e && e.message ? e.message : e),
                cover_url: '', latest_chapter: '', rating: '-', views: '-'
            }] };
        }
    },

    async getDetail(id) {
        const slug = toSlug(id);
        const html = await fetchHtml(BASE + '/komik/' + slug + '/');

        const title = clean((html.match(/<h1 class="d-title"[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '') || slug.replace(/-/g, ' ');

        let cover = '';
        const og = html.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
        if (og) cover = absUrl(og[1]);

        const syn = html.match(/class="syn-body"[^>]*>([\s\S]*?)<\/div>/i);
        const description = syn ? cleanKeepLines(syn[1]) : 'Tidak ada deskripsi.';

        const genres = [];
        const gBlock = html.match(/class="d-genres"[^>]*>([\s\S]*?)<\/div>/i);
        if (gBlock) {
            const gr = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
            let g;
            while ((g = gr.exec(gBlock[1])) !== null) {
                const name = clean(g[1]);
                if (name && genres.indexOf(name) === -1) genres.push(name);
            }
        }

        const rate = html.match(/id="heroRate"[^>]*>([^<]+)</i);

        const chapters = [];
        const seen = {};
        const liRe = /<li\b[^>]*data-slug="[^"]*"[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        let c;
        while ((c = liRe.exec(html)) !== null) {
            const href = absUrl(c[1]);
            if (seen[href]) continue;
            seen[href] = true;
            const name = c[2].match(/class="ch-name"[^>]*>([\s\S]*?)<\/span>/i);
            const time = c[2].match(/<time[^>]*datetime="([^"]+)"/i);
            chapters.push({
                id: href,
                title: name ? clean(name[1]) : decodeURIComponent((href.match(/\/(chapter-[^\/]+)\/?$/) || [])[1] || 'Chapter'),
                endpoint: href,
                date: time ? time[1].substring(0, 10) : ''
            });
        }

        return {
            title: title,
            cover_url: cover,
            description: description,
            author: infoValue(html, 'Author') || 'Unknown',
            artist: infoValue(html, 'Artist') || 'Unknown',
            rating: rate ? clean(rate[1]) : '-',
            views: '-',
            genres: genres.length ? genres : ['Komik'],
            chapters: chapters // terbaru -> terlama, sesuai urutan situs
        };
    },

    async getChapterImages(endpoint) {
        const html = await fetchHtml(absUrl(endpoint));

        const images = [];
        const seen = {};
        const tagRe = /<img\b[^>]*>/gi;
        let t;
        while ((t = tagRe.exec(html)) !== null) {
            const tag = t[0];
            // Gambar halaman punya alt "... halaman N" dan berasal dari path /manga/.../chapter-XX/
            if (!/halaman\s*\d+/i.test(attr(tag, 'alt'))) continue;
            const src = absUrl(attr(tag, 'data-src') || attr(tag, 'src'));
            if (src && !seen[src]) {
                seen[src] = true;
                images.push(src);
            }
        }

        // Cadangan: ambil dari tag preload / URL host gambar langsung
        if (images.length === 0) {
            const re = /https?:\/\/[a-z0-9.-]*downloader-app\.eu\.org\/manga\/[^"'\s<>)]+\.(?:webp|jpe?g|png)/gi;
            let m;
            while ((m = re.exec(html)) !== null) {
                if (!seen[m[0]]) { seen[m[0]] = true; images.push(m[0]); }
            }
        }
        return images;
    }
};
})();
