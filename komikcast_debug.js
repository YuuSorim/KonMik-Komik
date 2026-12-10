// ID: ext_komikcast_debug
// NAME: Komikcast DEBUG
// TYPE: comic
// VERSION: 0.0.2
// COLOR: #FF6D00
// ICON: https://komikcast.top/favicon-48.png?v=kc3
// REFERER: https://komikcast.top/

// Versi UJI. Cara pakai:
// 1) Buka katalog -> harus muncul beberapa kartu "INFO ..." (artinya ekstensi jalan).
// 2) Ketik "tes" di kolom cari -> muncul hasil uji koneksi ke komikcast.top.

const URL_LIST = 'https://komikcast.top/manga';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function card(title) {
    return { id: 'debug-' + Math.random().toString(36).slice(2, 8), title: title, cover_url: '', latest_chapter: '', rating: '-', views: '-' };
}

function withTimeout(promise, ms) {
    if (typeof setTimeout !== 'function') return promise;
    return new Promise(function (resolve, reject) {
        const t = setTimeout(function () { reject(new Error('TIMEOUT ' + (ms / 1000) + 's')); }, ms);
        promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
}

async function probe(label, url, opts) {
    const t0 = Date.now();
    try {
        const res = await withTimeout(fetch(url, opts), 12000);
        const text = await withTimeout(res.text(), 12000);
        const cards = (text.match(/class="card card-hover/g) || []).length;
        const title = ((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [0, ''])[1] || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        return label + ': HTTP ' + res.status + ' | ' + text.length + ' byte | ' + cards + ' kartu | ' + (Date.now() - t0) + 'ms | ' + title;
    } catch (e) {
        return label + ': GAGAL (' + (e && e.message ? e.message : e) + ') ' + (Date.now() - t0) + 'ms';
    }
}

var KonmikExtension = {
    async getList(page, query, filters) {
        const env = [
            card('INFO setTimeout: ' + (typeof setTimeout)),
            card('INFO fetch: ' + (typeof fetch)),
            card('INFO Promise.race: ' + (typeof Promise.race)),
            card('INFO page=' + page + ' query="' + (query || '') + '"'),
        ];
        if (!query || String(query).trim().toLowerCase() !== 'tes') {
            env.push(card('Ketik "tes" di kolom cari untuk uji koneksi'));
            return { manga_list: env };
        }
        const BR = {
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
            'Accept-Encoding': 'gzip, deflate',
            'Upgrade-Insecure-Requests': '1',
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'none',
            'Sec-Fetch-User': '?1',
        };
        const tests = [
            probe('A header lengkap', 'https://komikcast.top/', { headers: BR }),
            probe('B www', 'https://www.komikcast.top/', { headers: BR }),
            probe('C http', 'http://komikcast.top/', { headers: BR }),
            probe('D /feed', 'https://komikcast.top/feed', { headers: BR }),
            probe('E pembanding example.com', 'https://example.com/', undefined),
            probe('F pembanding mgkomik', 'https://web1.mgkomik.cc/', undefined),
        ];
        const res = await Promise.all(tests);
        const out = res.map(function (t) { return card(t); });
        return { manga_list: out.concat(env) };
    },
    async getDetail(id) {
        return { title: 'DEBUG', cover_url: '', description: 'Ekstensi uji.', author: '-', artist: '-', rating: '-', views: '-', genres: [], chapters: [] };
    },
    async getChapterImages(id) { return []; },
};
