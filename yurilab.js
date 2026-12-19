// ID: ext_yurilab
// NAME: YuriLabs
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #E91E8C
// ICON: https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png
// REFERER: https://yurilab.top/

const YL_BASE = 'https://yurilab.top';
const YL_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Referer': YL_BASE + '/',
    'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8'
};

async function ylFetch(url, options) {
    const opts = options || {};
    const req = {
        method: opts.method || 'GET',
        headers: Object.assign({}, YL_HEADERS, opts.headers || {})
    };
    if (opts.body) req.body = opts.body;
    const res = await fetch(url, req);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
}

function ylText(str) {
    if (!str) return '';
    return str
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(parseInt(n, 10)); })
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
}

function ylAbs(u) {
    if (!u) return '';
    u = u.trim();
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (u.charAt(0) === '/') return YL_BASE + u;
    return u;
}

function ylImgSrc(tag) {
    if (!tag) return '';
    const attrs = ['data-src', 'data-lazy-src', 'data-original', 'data-cfsrc', 'src'];
    for (let i = 0; i < attrs.length; i++) {
        const m = tag.match(new RegExp('\\s' + attrs[i] + '=["\']([^"\']+)["\']', 'i'));
        if (m && !/^data:/i.test(m[1].trim())) return ylAbs(m[1]);
    }
    return '';
}

function ylSeriesUrl(id) {
    if (/^https?:/i.test(id)) return id;
    return YL_BASE + '/series/' + id.replace(/^\/+|\/+$/g, '') + '/';
}

function ylParseChapters(h) {
    const out = [];
    const seen = {};
    const re = /<li[^>]+class=["'][^"']*wp-manga-chapter[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi;
    let m;
    while ((m = re.exec(h)) !== null) {
        const li = m[1];
        const a = li.match(/<a[^>]+href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
        if (!a) continue;
        const href = a[1].trim();
        // Chapter premium/terkunci biasanya href="#" -> tidak bisa dibaca tanpa login
        if (!href || href === '#' || /^javascript:/i.test(href)) continue;
        const url = ylAbs(href);
        if (seen[url]) continue;
        seen[url] = true;
        const d = li.match(/chapter-release-date[^>]*>\s*(?:<i>)?\s*([^<]*)/i);
        out.push({
            id: url,
            title: ylText(a[2]),
            endpoint: url,
            date: d ? ylText(d[1]) : ''
        });
    }
    return out;
}

var KonmikExtension = {
    async _list(page, query, filters) {
        page = page || 1;
        const sort = filters && String(filters.sort).toLowerCase() === 'popular' ? 'views' : 'latest';
        const q = query ? encodeURIComponent(query.trim()) : '';
        const path = page > 1 ? '/page/' + page + '/' : '/';
        const url = YL_BASE + path + '?s=' + q + '&post_type=wp-manga&m_orderby=' + sort;

        const html = await ylFetch(url);
        // Markup YuriLabs: <div class="manga__item"> ... <div class="post-title font-title"><h2><a href=...>
        const blocks = html
            .split(/<div[^>]+class=["']manga__item[^"']*["'][^>]*>/i)
            .slice(1);

        const list = [];
        const seen = {};
        for (let i = 0; i < blocks.length; i++) {
            const b = blocks[i];
            const a = b.match(/<div[^>]+class=["']post-title[^"']*["'][^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
            if (!a) continue;
            const id = ylAbs(a[1]);
            if (seen[id] || id.indexOf('/series/') === -1) continue;
            seen[id] = true;

            const imgTag = (b.match(/<img[^>]*>/i) || [''])[0];
            const total = b.match(/class=["']total["'][^>]*>([^<]*)</i);

            list.push({
                id: id,
                title: ylText(a[2]),
                cover_url: ylImgSrc(imgTag),
                latest_chapter: total ? ylText(total[1]) : '',
                rating: '-',
                views: '-'
            });
        }
        if (list.length === 0 && page === 1) {
            throw new Error('0 komik terbaca, len=' + html.length + ' awal=' + html.substring(0, 150).replace(/\s+/g, ' '));
        }
        return { manga_list: list };
    },

    async getList(page, query, filters) {
        try {
            return await KonmikExtension._list(page, query, filters);
        } catch (e) {
            if (page > 1) return { manga_list: [] };
            // tampilkan error sebagai kartu agar tidak berhenti di skeleton
            const msg = String(e && e.message ? e.message : e);
            const out = [];
            for (let k = 0; k < msg.length && out.length < 8; k += 60) {
                out.push({
                    id: YL_BASE + '/series/error-' + out.length + '/',
                    title: (k === 0 ? 'ERR: ' : '') + msg.substring(k, k + 60),
                    cover_url: 'https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png',
                    latest_chapter: '',
                    rating: '-',
                    views: '-'
                });
            }
            return { manga_list: out };
        }
    },

    async getDetail(slug) {
        const url = ylSeriesUrl(slug);
        const html = await ylFetch(url);

        // Judul (buang badge HOT/NEW di dalam <span>)
        const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const title = h1 ? ylText(h1[1].replace(/<span[\s\S]*?<\/span>/gi, '')) : 'Unknown Title';

        // Cover
        let cover = '';
        const og = html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i) ||
                   html.match(/content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
        if (og) cover = og[1];
        if (!cover) {
            const thumb = html.match(/<div[^>]+class=["'][^"']*summary_image[^"']*["'][^>]*>[\s\S]*?(<img[^>]*>)/i);
            if (thumb) cover = ylImgSrc(thumb[1]);
        }

        // Sinopsis
        let description = '';
        const desc = html.match(/(?:description-summary|summary__content)[^>]*>([\s\S]*?)<\/div>/i);
        if (desc) description = ylText(desc[1]);
        if (!description) {
            const md = html.match(/name=["']description["'][^>]*content=["']([^"']+)["']/i);
            if (md) description = ylText(md[1]);
        }
        if (!description) description = 'Tidak ada deskripsi.';

        // Author / artist
        const pick = function (label) {
            const m = html.match(new RegExp(label + '[\\s\\S]*?summary-content[^>]*>([\\s\\S]*?)<\\/div>', 'i'));
            return m ? ylText(m[1]) : '';
        };
        const author = pick('Author\\(s\\)');
        const artist = pick('Artist\\(s\\)');

        // Genre (hanya bagian atas halaman, sebelum diskusi/related)
        const head = html.split(/manga-discussion|related-manga|Related Series/i)[0];
        const genres = [];
        const gre = /<a[^>]+href=["'][^"']*\/series-genre\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
        let gm;
        while ((gm = gre.exec(head)) !== null) {
            const g = ylText(gm[1]);
            if (g && genres.indexOf(g) === -1) genres.push(g);
        }

        // Daftar bab: coba inline dulu, lalu AJAX Madara
        let chapters = ylParseChapters(html);
        if (chapters.length === 0) {
            try {
                const ajaxUrl = url.replace(/\/?$/, '/') + 'ajax/chapters/';
                const ah = await ylFetch(ajaxUrl, {
                    method: 'POST',
                    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: ''
                });
                chapters = ylParseChapters(ah);
            } catch (e) { /* lanjut ke fallback */ }
        }
        if (chapters.length === 0) {
            const idm = html.match(/rating-post-id["'][^>]*value=["'](\d+)["']/i) ||
                        html.match(/["']manga_id["']\s*:\s*["']?(\d+)/i) ||
                        html.match(/shortlink["'][^>]*href=["'][^"']*\?p=(\d+)/i);
            if (idm) {
                try {
                    const ah2 = await ylFetch(YL_BASE + '/wp-admin/admin-ajax.php', {
                        method: 'POST',
                        headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' },
                        body: 'action=manga_get_chapters&manga=' + idm[1]
                    });
                    chapters = ylParseChapters(ah2);
                } catch (e) { /* abaikan */ }
            }
        }

        return {
            title: title,
            cover_url: ylAbs(cover),
            description: description,
            author: author || 'Unknown',
            artist: artist || author || 'Unknown',
            rating: '-',
            views: '-',
            genres: genres.length ? genres : ['Yuri'],
            chapters: chapters // terbaru -> terlama
        };
    },

    async getChapterImages(endpoint) {
        const url = /^https?:/i.test(endpoint) ? endpoint : ylAbs(endpoint);
        const html = await ylFetch(url);

        const idx = html.search(/reading-content/i);
        const region = idx >= 0 ? html.substring(idx) : html;

        const tags = region.match(/<img[^>]*>/gi) || [];
        const strict = [];
        const loose = [];
        for (let i = 0; i < tags.length; i++) {
            const src = ylImgSrc(tags[i]);
            if (!src) continue;
            if (/wp-manga-chapter-img/i.test(tags[i])) strict.push(src);
            else loose.push(src);
        }

        let images = strict.length ? strict : loose;
        // buang duplikat berurutan
        images = images.filter(function (s, i) { return images.indexOf(s) === i; });

        if (images.length === 0) {
            if (/Premium Chapter|login/i.test(html)) {
                throw new Error('Bab ini terkunci (premium) dan butuh login di situs.');
            }
            throw new Error('Gambar bab tidak ditemukan.');
        }
        return images;
    }
};
