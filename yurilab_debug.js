// ID: ext_yurilab_debug
// NAME: YuriLabs Debug
// TYPE: comic
// VERSION: 0.0.2
// COLOR: #E91E8C
// ICON: https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png
// REFERER: https://yurilab.top/

var DBG_ICON = 'https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png';

var KonmikExtension = {
    async getList(page, query, filters) {
        if (page > 1) return { manga_list: [] };
        const out = [];
        const add = function (t) {
            out.push({
                id: 'https://yurilab.top/series/dbg-' + out.length + '/',
                title: t,
                cover_url: DBG_ICON,
                latest_chapter: 'dbg',
                rating: '-',
                views: '-'
            });
        };

        // MODE A (default, tanpa jaringan): cek apakah aplikasi menampilkan item dari ekstensi
        if (!query || query.trim().toLowerCase() !== 'net') {
            add('A: getList dipanggil');
            add('page=' + page + ' query=[' + query + ']');
            add('filters=' + JSON.stringify(filters));
            add('fetch=' + (typeof fetch) + ' setTimeout=' + (typeof setTimeout) + ' Promise=' + (typeof Promise));
            add('Ketik: net  di kolom cari untuk tes jaringan');
            return { manga_list: out };
        }

        // MODE B (query "net"): tes jaringan
        try {
            add('B: mulai fetch');
            const t0 = Date.now();
            const res = await fetch('https://yurilab.top/?s=&post_type=wp-manga&m_orderby=latest', {
                method: 'GET',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
                    'Referer': 'https://yurilab.top/'
                }
            });
            add('status=' + res.status + ' ms=' + (Date.now() - t0));
            const html = await res.text();
            add('len=' + html.length);
            const i = html.indexOf('/series/');
            add('idx=' + i + ' tabs=' + (html.indexOf('c-tabs-item') >= 0) + ' pid=' + (html.indexOf('page-item-detail') >= 0) + ' cf=' + (/cloudflare|just a moment/i.test(html)));
            const snip = i >= 0 ? html.substring(Math.max(0, i - 300), i + 500) : html.substring(0, 500);
            const clean = snip.replace(/\s+/g, ' ');
            for (let k = 0; k < clean.length; k += 70) add(clean.substring(k, k + 70));
        } catch (e) {
            add('ERR ' + e);
        }
        return { manga_list: out };
    },
    async getDetail(slug) {
        return { title: 'debug', cover_url: DBG_ICON, description: '', author: '', artist: '', rating: '-', views: '-', genres: [], chapters: [] };
    },
    async getChapterImages(endpoint) {
        return [];
    }
};
