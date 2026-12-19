// ID: ext_softkomik
// NAME: Softkomik (ID)
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #FF6B35
// ICON: https://softkomik.app/icon.jpg
// REFERER: https://softkomik.app/

const BASE = 'https://softkomik.app';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Referer': 'https://softkomik.app/',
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
        .replace(/&#39;|&#x27;|&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/&#8217;/g, "'")
        .replace(/&#8211;/g, '-');
}

function clean(s) {
    return decodeEntities((s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function cleanKeepLines(s) {
    return decodeEntities(
        (s || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/p>/gi, '\n\n')
            .replace(/<[^>]+>/g, '')
    ).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function absUrl(href) {
    href = decodeEntities(href || '');
    if (/^https?:\/\//i.test(href)) return href;
    if (href.startsWith('//')) return 'https:' + href;
    return BASE + (href.startsWith('/') ? '' : '/') + href;
}

// Next.js membungkus cover lewat /_next/image?url=<encoded>; ambil URL aslinya.
function unwrapImage(src) {
    src = decodeEntities(src || '');
    const m = src.match(/_next\/image\?url=([^&]+)/);
    if (m) {
        try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
    }
    return absUrl(src);
}

function firstImage(block) {
    const tag = block.match(/<img\b[^>]*>/i);
    if (!tag) return '';
    const t = tag[0];
    const m = t.match(/\bdata-src=["']([^"']+)["']/i) || t.match(/\bsrc=["']([^"']+)["']/i);
    if (m) return unwrapImage(m[1]);
    const ss = t.match(/\bsrcset=["']([^"'\s]+)/i);
    return ss ? unwrapImage(ss[1]) : '';
}

function metaContent(html, prop) {
    const a = html.match(new RegExp('<meta[^>]+property=["\']' + prop + '["\'][^>]*content=["\']([^"\']*)["\']', 'i'));
    if (a) return decodeEntities(a[1]);
    const b = html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*property=["\']' + prop + '["\']', 'i'));
    return b ? decodeEntities(b[1]) : '';
}

function tableValue(html, label) {
    const re = new RegExp(label + '\\s*(?:<[^>]+>\\s*)*<\\/t[hd]>\\s*<t[dh][^>]*>([\\s\\S]*?)<\\/t[dh]>', 'i');
    const m = html.match(re);
    return m ? clean(m[1]) : '';
}

// Parsing kartu komik (dipakai di beranda & halaman daftar)
function parseCards(html) {
    const anchorRe = /<a\b[^>]*href=["'](?:https?:\/\/softkomik\.(?:app|org))?\/([a-z0-9-]+-bahasa-indonesia)\/?["'][^>]*>([\s\S]*?)<\/a>/gi;
    const hits = [];
    let m;
    while ((m = anchorRe.exec(html)) !== null) {
        hits.push({ slug: m[1], start: m.index, inner: m[2] });
    }

    // Kelompokkan hit berurutan dengan slug sama menjadi satu kartu
    const runs = [];
    for (const h of hits) {
        const last = runs[runs.length - 1];
        if (last && last.slug === h.slug) last.hits.push(h);
        else runs.push({ slug: h.slug, start: h.start, hits: [h] });
    }

    const items = [];
    const seen = new Set();
    for (let i = 0; i < runs.length; i++) {
        const run = runs[i];
        if (seen.has(run.slug)) continue;
        seen.add(run.slug);

        const end = i + 1 < runs.length ? runs[i + 1].start : Math.min(html.length, run.start + 3000);
        const block = html.slice(run.start, end);

        let title = '';
        for (const h of run.hits) {
            const t = clean(h.inner);
            if (t.length > title.length) title = t;
        }
        if (!title) {
            const alt = block.match(/\balt=["']([^"']+)["']/i);
            if (alt) title = clean(alt[1]);
        }
        if (!title) title = run.slug.replace(/-bahasa-indonesia$/, '').replace(/-/g, ' ');

        const ch = block.match(/\/chapter\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/i);

        items.push({
            id: run.slug,
            title: title,
            cover_url: firstImage(block),
            latest_chapter: ch ? clean(ch[1]) : '',
            rating: '-',
            views: '-'
        });
    }
    return items;
}

var KonmikExtension = {
    async getList(page, query, filters) {
        page = page || 1;
        const sort = filters && filters.sort ? filters.sort : 'latest';
        let url;

        if (query && query.trim().length > 0) {
            // CATATAN: parameter pencarian belum diverifikasi, cek di browser lalu sesuaikan.
            url = BASE + '/komik/list?search=' + encodeURIComponent(query.trim()) + (page > 1 ? '&page=' + page : '');
        } else if (sort === 'popular') {
            if (page > 1) return { manga_list: [] };
            url = BASE + '/';
        } else {
            url = BASE + '/komik/list' + (page > 1 ? '?page=' + page : '');
        }

        let html = await fetchHtml(url);

        // Untuk "popular", ambil hanya bagian "Komik Populer Hari Ini" di beranda
        if (url === BASE + '/') {
            const cut = html.indexOf('Update Terbaru');
            if (cut > 0) html = html.slice(0, cut);
        }

        return { manga_list: parseCards(html) };
    },

    async getDetail(slug) {
        const url = /^https?:\/\//i.test(slug) ? slug : BASE + '/' + slug.replace(/^\//, '');
        const html = await fetchHtml(url);

        let title = clean((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
        if (!title) title = metaContent(html, 'og:title').replace(/\s*Bahasa Indonesia\s*\|\s*Softkomik\s*$/i, '');

        let cover = metaContent(html, 'og:image');
        if (!cover || /icon\.jpg$/i.test(cover)) {
            const imgBlock = html.match(/<img\b[^>]*alt=["']Cover[^"']*["'][^>]*>/i);
            if (imgBlock) cover = firstImage(imgBlock[0]) || cover;
        }

        let description = '';
        const syn = html.match(/<h2[^>]*>\s*Sinopsis[\s\S]*?<\/h2>([\s\S]*?)(?=<h2|<h3)/i);
        if (syn) description = cleanKeepLines(syn[1]);
        if (!description) description = 'Tidak ada deskripsi.';

        const genres = [];
        const genreRe = /<a\b[^>]*href=["'][^"']*\/komik\/genre\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi;
        let g;
        while ((g = genreRe.exec(html)) !== null) {
            const name = clean(g[1]);
            if (name && genres.indexOf(name) === -1) genres.push(name);
        }

        const ratingM = html.match(/([\d.]+)\s*\/\s*5\.0/);
        const status = tableValue(html, 'Status');
        const type = tableValue(html, 'Jenis Komik');

        const chapters = [];
        const chSeen = {};
        const chRe = /<a\b[^>]*href=["']([^"']*\/chapter\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let c;
        while ((c = chRe.exec(html)) !== null) {
            const text = clean(c[2]);
            // lewati tombol "Chapter Awal" / "Chapter Terbaru" (duplikat)
            if (/\b(Awal|Terbaru)\b/i.test(text)) continue;
            const href = absUrl(c[1]);
            if (chSeen[href]) continue;
            chSeen[href] = true;

            let chTitle = text;
            if (!chTitle) {
                const last = decodeEntities(c[1]).split('/chapter/')[1] || '';
                try { chTitle = 'Chapter ' + decodeURIComponent(last); } catch (e) { chTitle = 'Chapter ' + last; }
            }
            chapters.push({ id: href, title: chTitle, endpoint: href, date: '' });
        }

        return {
            title: title || 'Unknown Title',
            cover_url: cover,
            description: description + (status || type ? '\n\n' + [type, status].filter(Boolean).join(' • ') : ''),
            author: 'Unknown',
            artist: 'Unknown',
            rating: ratingM ? ratingM[1] : '0.0',
            views: '-',
            genres: genres.length ? genres : ['Komik'],
            chapters: chapters // terbaru -> terlama, sesuai urutan situs
        };
    },

    async getChapterImages(endpoint) {
        const url = /^https?:\/\//i.test(endpoint) ? endpoint : absUrl(endpoint);
        const html = await fetchHtml(url);

        const images = [];
        const seen = {};
        const push = function (u) {
            u = decodeEntities(u);
            if (u && !seen[u]) { seen[u] = true; images.push(u); }
        };

        // Utama: gambar halaman bertuliskan alt "Halaman N"
        const tagRe = /<img\b[^>]*>/gi;
        let t;
        while ((t = tagRe.exec(html)) !== null) {
            const tag = t[0];
            if (!/alt=["']Halaman\s*\d+/i.test(tag)) continue;
            const s = tag.match(/\bdata-src=["']([^"']+)["']/i) || tag.match(/\bsrc=["']([^"']+)["']/i);
            if (s) push(unwrapImage(s[1]));
        }

        // Cadangan: ambil semua URL dari host gambar chapter
        if (images.length === 0) {
            const re = /https?:\/\/image\.komik\.im\/[^"'\s)<>\\]+/g;
            let m;
            while ((m = re.exec(html)) !== null) push(m[0]);
        }

        return images;
    }
};
