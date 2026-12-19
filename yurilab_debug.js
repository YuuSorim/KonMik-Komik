// ID: ext_yurilab_debug
// NAME: YuriLabs Debug
// TYPE: comic
// VERSION: 0.0.3
// COLOR: #E91E8C
// ICON: https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png
// REFERER: https://yurilab.top/

var DBG_ICON = 'https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-270x270.png';
var DBG_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function dbgTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
        const t = setTimeout(function () { reject(new Error('TIMEOUT ' + ms + 'ms')); }, ms);
        p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
}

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

        if (!query || query.trim().toLowerCase() !== 'net') {
            add('Ketik: net  di kolom cari (tunggu sampai 40 detik)');
            return { manga_list: out };
        }

        const run = async function (label, url, opts) {
            const t0 = Date.now();
            try {
                const res = await dbgTimeout(opts ? fetch(url, opts) : fetch(url), 10000);
                const txt = await dbgTimeout(res.text(), 10000);
                add(label + ' OK ' + res.status + ' len=' + txt.length + ' ' + (Date.now() - t0) + 'ms');
                return txt;
            } catch (e) {
                add(label + ' ' + e + ' ' + (Date.now() - t0) + 'ms');
                return null;
            }
        };

        const hdr = { headers: { 'User-Agent': DBG_UA, 'Referer': 'https://yurilab.top/' } };
        await run('T1 example.com', 'https://example.com/', null);
        await run('T2 yurilab home polos', 'https://yurilab.top/', null);
        await run('T3 yurilab home+header', 'https://yurilab.top/', hdr);
        const html = await run('T4 yurilab search+header', 'https://yurilab.top/?s=&post_type=wp-manga&m_orderby=latest', hdr);

        if (html) {
            const i = html.indexOf('/series/');
            add('idx=' + i + ' tabs=' + (html.indexOf('c-tabs-item') >= 0) + ' pid=' + (html.indexOf('page-item-detail') >= 0) + ' cf=' + (/cloudflare|just a moment/i.test(html)));
            const snip = i >= 0 ? html.substring(Math.max(0, i - 300), i + 500) : html.substring(0, 500);
            const clean = snip.replace(/\s+/g, ' ');
            for (let k = 0; k < clean.length; k += 70) add(clean.substring(k, k + 70));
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
