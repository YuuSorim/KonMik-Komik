// ID: ext_komikcast_debug
// NAME: Komikcast DEBUG
// TYPE: comic
// VERSION: 0.0.1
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
        const t = setTimeout(function () { reject(new Error('TIMEOUT ' + (ms / 1000) + ' detik')); }, ms);
        promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
}

async function probe(label, url, opts) {
    const t0 = Date.now();
    try {
        const res = await withTimeout(fetch(url, opts), 20000);
        const text = await withTimeout(res.text(), 20000);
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
        const out = [];
        out.push(card(await probe('UJI1 tanpa header', URL_LIST, undefined)));
        out.push(card(await probe('UJI2 dengan header', URL_LIST, { headers: { 'User-Agent': UA, 'Referer': 'https://komikcast.top/' } })));
        out.push(card(await probe('UJI3 beranda', 'https://komikcast.top/', { headers: { 'User-Agent': UA } })));
        return { manga_list: out.concat(env) };
    },
    async getDetail(id) {
        return { title: 'DEBUG', cover_url: '', description: 'Ekstensi uji.', author: '-', artist: '-', rating: '-', views: '-', genres: [], chapters: [] };
    },
    async getChapterImages(id) { return []; },
};
