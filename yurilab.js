// ID: ext_yurilab
// NAME: YuriLabs (ID)
// TYPE: comic
// VERSION: 1.0.3
// COLOR: #E85D9A
// ICON: https://yurilab.top/wp-content/uploads/2025/02/cropped-Illustration16-scaled-1-192x192.png
// REFERER: https://yurilab.top/

// Situs Madara (WordPress), konten yuri berbahasa Indonesia, sebagian 18+.
// - Daftar/detail dibaca dari HTML dengan RegExp.
// - Daftar chapter dimuat lewat POST /series/<slug>/ajax/chapters/?t=<halaman> (10 chapter per halaman).
// - Gambar chapter terenkripsi (plugin "chapter images protection"); kunci pembukanya ikut dikirim di
//   halaman chapter, sama seperti yang dipakai browser. Pembuka enkripsi ditulis dengan JS biasa di bawah.
// - Chapter premium (berikon gembok, butuh login/koin) TIDAK ditampilkan.

const BASE = 'https://yurilab.top';

// ---------------------------------------------------------------------------
// OPSIONAL - kalau situs menahan/menantang app (Cloudflare), isi dua baris ini dari browser laptop:
//   1) F12 > Application > Cookies > https://yurilab.top > salin nilai "cf_clearance"
//   2) F12 > Console > ketik: navigator.userAgent > salin hasilnya
// Cookie terikat ke jaringan (IP) dan User-Agent itu, dan akan kedaluwarsa. Jangan upload file
// yang sudah berisi cookie ke repo publik.
const CF_CLEARANCE = '';
const BROWSER_UA = '';
// ---------------------------------------------------------------------------

const UA = BROWSER_UA || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': BASE + '/',
};
if (CF_CLEARANCE) headers['Cookie'] = 'cf_clearance=' + CF_CLEARANCE.replace(/^cf_clearance=/, '');

// ---- Pembuka enkripsi (MD5 + AES-256-CBC, JS murni) ----------------------------
// ---- MD5 (murni JS) --------------------------------------------------------
function md5bytes(bytes) {
    const K = [], S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
               4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    const len = bytes.length;
    const padded = bytes.slice();
    padded.push(0x80);
    while (padded.length % 64 !== 56) padded.push(0);
    const bitLo = (len * 8) >>> 0, bitHi = Math.floor(len / 536870912) >>> 0;
    for (let i = 0; i < 4; i++) padded.push((bitLo >>> (8 * i)) & 255);
    for (let i = 0; i < 4; i++) padded.push((bitHi >>> (8 * i)) & 255);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < padded.length; off += 64) {
        const M = [];
        for (let i = 0; i < 16; i++) {
            M[i] = (padded[off + i * 4] | (padded[off + i * 4 + 1] << 8) | (padded[off + i * 4 + 2] << 16) | (padded[off + i * 4 + 3] << 24)) >>> 0;
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            F = (F + A + K[i] + M[g]) >>> 0;
            A = D; D = C; C = B;
            B = (B + (((F << S[i]) | (F >>> (32 - S[i]))) >>> 0)) >>> 0;
        }
        a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = [];
    [a0, b0, c0, d0].forEach(w => { for (let i = 0; i < 4; i++) out.push((w >>> (8 * i)) & 255); });
    return out;
}

// ---- AES-256-CBC dekripsi (murni JS) ---------------------------------------
let AES_SBOX = null, AES_INV = null;
function aesInit() {
    if (AES_SBOX) return;
    const s = new Array(256), inv = new Array(256);
    let p = 1, q = 1;
    do {
        p = p ^ ((p << 1) & 255) ^ (p & 0x80 ? 0x1b : 0);
        q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
        if (q & 0x80) q ^= 0x09;
        const x = q ^ ((q << 1) | (q >> 7)) & 255 ^ ((q << 2) | (q >> 6)) & 255 ^ ((q << 3) | (q >> 5)) & 255 ^ ((q << 4) | (q >> 4)) & 255;
        s[p] = (x ^ 0x63) & 255;
    } while (p !== 1);
    s[0] = 0x63;
    for (let i = 0; i < 256; i++) inv[s[i]] = i;
    AES_SBOX = s; AES_INV = inv;
}
function gmul(a, b) {
    let r = 0;
    while (b) { if (b & 1) r ^= a; a = ((a << 1) ^ (a & 0x80 ? 0x11b : 0)) & 255; b >>= 1; }
    return r;
}
function expandKey(key) {
    aesInit();
    const nk = key.length / 4, nr = nk + 6, w = [];
    for (let i = 0; i < nk; i++) w.push(key.slice(i * 4, i * 4 + 4));
    let rcon = 1;
    for (let i = nk; i < 4 * (nr + 1); i++) {
        let t = w[i - 1].slice();
        if (i % nk === 0) {
            t = [AES_SBOX[t[1]] ^ rcon, AES_SBOX[t[2]], AES_SBOX[t[3]], AES_SBOX[t[0]]];
            rcon = gmul(rcon, 2);
        } else if (nk > 6 && i % nk === 4) {
            t = t.map(x => AES_SBOX[x]);
        }
        w.push([w[i - nk][0] ^ t[0], w[i - nk][1] ^ t[1], w[i - nk][2] ^ t[2], w[i - nk][3] ^ t[3]]);
    }
    return { w, nr };
}
function decryptBlock(block, ks) {
    const st = block.slice();
    const addRound = r => { for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) st[c * 4 + i] ^= ks.w[r * 4 + c][i]; };
    addRound(ks.nr);
    for (let r = ks.nr - 1; r >= 0; r--) {
        // InvShiftRows
        const t = st.slice();
        for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) st[((c + i) % 4) * 4 + i] = t[c * 4 + i];
        // InvSubBytes
        for (let i = 0; i < 16; i++) st[i] = AES_INV[st[i]];
        addRound(r);
        if (r > 0) {
            for (let c = 0; c < 4; c++) {
                const a = st.slice(c * 4, c * 4 + 4);
                st[c * 4]     = gmul(a[0], 14) ^ gmul(a[1], 11) ^ gmul(a[2], 13) ^ gmul(a[3], 9);
                st[c * 4 + 1] = gmul(a[0], 9)  ^ gmul(a[1], 14) ^ gmul(a[2], 11) ^ gmul(a[3], 13);
                st[c * 4 + 2] = gmul(a[0], 13) ^ gmul(a[1], 9)  ^ gmul(a[2], 14) ^ gmul(a[3], 11);
                st[c * 4 + 3] = gmul(a[0], 11) ^ gmul(a[1], 13) ^ gmul(a[2], 9)  ^ gmul(a[3], 14);
            }
        }
    }
    return st;
}
function aesCbcDecrypt(data, key, iv) {
    const ks = expandKey(key);
    const out = [];
    let prev = iv;
    for (let i = 0; i < data.length; i += 16) {
        const blk = data.slice(i, i + 16);
        const dec = decryptBlock(blk, ks);
        for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = blk;
    }
    const pad = out[out.length - 1];
    if (pad >= 1 && pad <= 16) out.length -= pad;
    return out;
}

// ---- Utilitas ---------------------------------------------------------------
function hexToBytes(h) { const o = []; for (let i = 0; i + 1 < h.length; i += 2) o.push(parseInt(h.substr(i, 2), 16)); return o; }
function strToBytes(s) { return Array.from(unescape(encodeURIComponent(s))).map(c => c.charCodeAt(0)); }
function bytesToStr(b) { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); try { return decodeURIComponent(escape(s)); } catch (e) { return s; } }
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64ToBytes(s) {
    s = s.replace(/[^A-Za-z0-9+\/]/g, '');
    const out = [];
    for (let i = 0; i < s.length; i += 4) {
        const n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) | ((i + 2 < s.length ? B64.indexOf(s[i + 2]) : 0) << 6) | (i + 3 < s.length ? B64.indexOf(s[i + 3]) : 0);
        out.push((n >> 16) & 255);
        if (i + 2 < s.length) out.push((n >> 8) & 255);
        if (i + 3 < s.length) out.push(n & 255);
    }
    return out;
}
// OpenSSL EVP_BytesToKey (MD5, 1 iterasi) seperti CryptoJS: password + salt -> key(32) + iv(16)
function evpKdf(pass, salt, len) {
    let out = [], prev = [];
    while (out.length < len) {
        prev = md5bytes(prev.concat(strToBytes(pass), salt));
        out = out.concat(prev);
    }
    return out.slice(0, len);
}
// chapter_data = {"ct": base64, "iv": hex, "s": salt hex}
function decryptChapterData(cd, password) {
    const d = evpKdf(password, hexToBytes(cd.s), 48);
    return bytesToStr(aesCbcDecrypt(b64ToBytes(cd.ct), d.slice(0, 32), d.slice(32, 48)));
}

// Batas waktu supaya app menampilkan pesan error, bukan loading tanpa akhir
function withTimeout(promise, ms, label) {
    if (typeof setTimeout !== 'function') return promise;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timeout ' + Math.round(ms / 1000) + ' detik: ' + label)), ms);
        promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
    });
}

// Saat Timeout, coba beberapa alamat lain dari situs yang sama supaya pesan error menunjukkan
// bagian mana yang tersangkut (http / https / www / API)
async function probe() {
    const targets = [
        ['http', 'http://yurilab.top/robots.txt'],
        ['https', 'https://yurilab.top/robots.txt'],
        ['www', 'https://www.yurilab.top/robots.txt'],
        ['api', 'https://yurilab.top/wp-json/'],
    ];
    const out = await Promise.all(targets.map(async t => {
        try {
            const r = await withTimeout(fetch(t[1], { headers }), 8000, t[1]);
            return t[0] + '=' + r.status;
        } catch (e) {
            return t[0] + '=' + (String(e.message).indexOf('Timeout') === 0 ? 'timeout' : String(e.message).slice(0, 30));
        }
    }));
    return out.join(' ');
}

async function fetchHtml(url) {
    let res;
    try {
        res = await withTimeout(fetch(url, { headers }), 40000, url);
    } catch (e) {
        if (String(e.message).indexOf('Timeout') === 0) {
            throw new Error(e.message + ' || tes: ' + (await probe()));
        }
        throw e;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status + ' - ' + url);
    return await withTimeout(res.text(), 40000, url);
}

async function postHtml(url, body) {
    const h = {
        'User-Agent': headers['User-Agent'],
        'Accept': '*/*',
        'Accept-Language': headers['Accept-Language'],
        'Referer': BASE + '/',
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    };
    if (headers['Cookie']) h['Cookie'] = headers['Cookie'];
    const res = await withTimeout(fetch(url, { method: 'POST', headers: h, body: body || '' }), 40000, url);
    if (!res.ok) throw new Error('HTTP ' + res.status + ' - ' + url);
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

function bigCover(url) {
    if (!url) return '';
    return url.replace(/-110x150(\.\w+)$/, '-350x476$1');
}

function emptyError(html, url) {
    if (/Just a moment|Checking your browser|cf-browser-verification|challenge-platform/i.test(html)) {
        return new Error('Situs memakai tantangan Cloudflare dan memblokir app (halaman "Just a moment..."): ' + url);
    }
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return new Error('Tidak ada komik. URL: ' + url + ' | panjang ' + html.length +
        ' | title: ' + (t ? decode(t[1]).slice(0, 80) : '-'));
}

// Kartu komik: <div class="manga__item"> ... <img src> ... <h2><a href=/series/slug>Judul</a></h2> ... 1 Chapters
function parseCards(html) {
    const out = [];
    const seen = {};
    const parts = html.split('<div class="manga__item');
    for (let i = 1; i < parts.length; i++) {
        const block = parts[i];
        const a = block.match(/<h2[^>]*>\s*<a\s+href="([^"]+\/series\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/);
        if (!a || seen[a[1]]) continue;
        seen[a[1]] = true;
        const img = block.match(/<img\s[^>]*?src="([^"]+)"/);
        const total = block.match(/<span class="total">([\s\S]*?)<\/span>/);
        out.push({
            id: a[1],
            title: decode(a[2]),
            cover_url: bigCover(img ? img[1] : ''),
            latest_chapter: total ? decode(total[1]) : '',
            rating: '-',
            views: '-',
        });
    }
    return out;
}

// Baris chapter dari respons AJAX; chapter premium (href="#") dilewati
function parseChapterRows(html) {
    const rows = [];
    const re = /<li class="wp-manga-chapter([^"]*)"[^>]*>([\s\S]*?)<\/li>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
        const cls = m[1];
        const inner = m[2];
        if (/premium-block|premium/.test(cls) && !/free-chap/.test(cls)) continue;
        const a = inner.match(/<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
        if (!a || a[1] === '#' || a[1].indexOf('http') !== 0) continue;
        if (/fa-lock/.test(a[2])) continue;
        const d = inner.match(/<span class="chapter-release-date">([\s\S]*?)<\/span>/);
        rows.push({
            id: a[1],
            title: decode(a[2]) || 'Chapter',
            endpoint: a[1],
            date: d ? (decode(d[1]) || '-') : '-',
        });
    }
    return rows;
}

function maxChapterPage(html) {
    let max = 1;
    const re = /data-page="(\d+)"/g;
    let m;
    while ((m = re.exec(html)) !== null) {
        const n = parseInt(m[1], 10);
        if (n > max) max = n;
    }
    return max;
}

async function loadAllChapters(seriesUrl, mangaId) {
    const base = seriesUrl.replace(/\/?$/, '/') + 'ajax/chapters/?t=';
    let first = await postHtml(base + '1', '');
    let rows = parseChapterRows(first);
    let pages = maxChapterPage(first);

    // Cadangan: cara lama Madara lewat admin-ajax.php
    if (!rows.length && mangaId) {
        const alt = await postHtml(BASE + '/wp-admin/admin-ajax.php', 'action=manga_get_chapters&manga=' + mangaId);
        return parseChapterRows(alt);
    }

    if (pages > 120) pages = 120;
    const rest = [];
    for (let p = 2; p <= pages; p++) rest.push(p);
    const chunks = [];
    for (let i = 0; i < rest.length; i += 6) chunks.push(rest.slice(i, i + 6));
    for (const chunk of chunks) {
        const results = await Promise.all(chunk.map(p => postHtml(base + p, '').catch(() => '')));
        for (const html of results) rows = rows.concat(parseChapterRows(html));
    }

    const seen = {};
    return rows.filter(r => { if (seen[r.id]) return false; seen[r.id] = true; return true; });
}

var KonmikExtension = {
    async getList(page, query, filters) {
        page = parseInt(page, 10) || 1;
        const q = query ? String(query).trim() : '';
        const sort = filters && filters.sort ? filters.sort : 'latest';
        let url;

        if (q) {
            url = (page > 1 ? BASE + '/page/' + page + '/' : BASE + '/') + '?s=' + encodeURIComponent(q) + '&post_type=wp-manga';
        } else if (filters && filters.genre) {
            url = BASE + '/series-genre/' + encodeURIComponent(String(filters.genre).trim()) + '/' + (page > 1 ? 'page/' + page + '/' : '');
        } else {
            url = BASE + '/all-series/' + (page > 1 ? 'page/' + page + '/' : '') + (sort === 'popular' ? '?m_orderby=views' : '');
        }

        const html = await fetchHtml(url);
        const cards = parseCards(html);
        if (!cards.length && page === 1 && !/results for|Nothing Found|No matches/i.test(html)) throw emptyError(html, url);
        return { manga_list: cards };
    },

    async getDetail(slug) {
        let url = String(slug);
        if (url.indexOf('http') !== 0) url = BASE + '/series/' + url.replace(/^\/?series\//, '').replace(/\/$/, '') + '/';
        const html = await fetchHtml(url);

        const t = html.match(/<h1[^>]*class="post-title"[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const title = t ? decode(t[1]) : 'Tanpa Judul';

        const ci = html.match(/<div class="summary_image">[\s\S]*?<img\s[^>]*?(?:data-src|src)="([^"]+)"/);
        const cover = ci ? ci[1] : '';

        let desc = '';
        const sc = html.match(/<div class="summary__content[^"]*">([\s\S]*?)<\/div>/);
        if (sc) desc = decode(sc[1].replace(/<\/p>/g, ' @@P@@ ').replace(/<br\s*\/?>/g, ' @@B@@ ')).replace(/( ?@@P@@ ?)+/g, '\n\n').replace(/ ?@@B@@ ?/g, '\n').trim();
        if (!desc) desc = 'Tidak ada deskripsi.';

        const alt = html.match(/<h5>\s*Alternative\s*<\/h5>\s*<\/div>\s*<div class="summary-content">([\s\S]*?)<\/div>/);
        if (alt && decode(alt[1])) desc += '\n\nAlternatif: ' + decode(alt[1]);
        const st = html.match(/<h5>\s*Status\s*<\/h5>\s*<\/div>\s*<div class="summary-content">([\s\S]*?)<\/div>/);
        if (st && decode(st[1])) desc += '\nStatus: ' + decode(st[1]);

        const names = (cls) => {
            const out = [];
            const blk = html.match(new RegExp('<div class="' + cls + '">([\\s\\S]*?)</div>'));
            if (blk) {
                const re = /<a [^>]*>([^<]+)<\/a>/g;
                let m;
                while ((m = re.exec(blk[1])) !== null) { const n = decode(m[1]); if (n && out.indexOf(n) === -1) out.push(n); }
            }
            return out;
        };
        const authors = names('author-content');
        const artists = names('artist-content');
        const genres = names('genres-content');

        const idm = html.match(/id="manga-chapters-holder"[^>]*data-id="(\d+)"/) || html.match(/"manga_id":"(\d+)"/);
        const chapters = await loadAllChapters(url, idm ? idm[1] : '');

        return {
            title: title,
            cover_url: cover,
            description: desc,
            author: authors.join(', ') || 'Unknown',
            artist: artists.join(', ') || authors.join(', ') || 'Unknown',
            rating: '-',
            views: '-',
            genres: genres.length ? genres : ['Yuri'],
            chapters: chapters,
        };
    },

    async getChapterImages(url) {
        const html = await fetchHtml(url);

        // 1) Gambar terenkripsi: var chapter_data='{"ct":"...","iv":"...","s":"..."}' + wpmangaprotectornonce
        const cdm = html.match(/var chapter_data\s*=\s*'([\s\S]*?)';/);
        const nonce = html.match(/wpmangaprotectornonce\s*=\s*'([^']+)'/);
        if (cdm && nonce) {
            const raw = cdm[1];
            const ct = raw.match(/\\?"ct\\?"\s*:\s*\\?"((?:[^"\\]|\\.)*?)\\?"\s*,/);
            const s = raw.match(/\\?"s\\?"\s*:\s*\\?"([0-9a-fA-F]+)\\?"/);
            if (ct && s) {
                const data = { ct: ct[1].replace(/\\\//g, '/').replace(/\\/g, ''), s: s[1] };
                const plain = decryptChapterData(data, nonce[1]);
                const urls = plain.replace(/\\/g, '').match(/https?:\/\/[^"',\]\s]+?\.(?:webp|jpg|jpeg|png|avif|gif)/gi) || [];
                if (urls.length) return urls;
            }
        }

        // 2) Chapter tanpa enkripsi: <img> biasa di dalam .reading-content
        const start = html.indexOf('class="reading-content"');
        const area = start >= 0 ? html.slice(start) : html;
        const out = [];
        const re = /<img\s[^>]*?(?:data-src|data-lazy-src|src)="\s*(https?:\/\/[^"\s]+)\s*"/g;
        let m;
        while ((m = re.exec(area)) !== null) {
            if (/WP-manga|chapter/i.test(m[1]) && out.indexOf(m[1]) === -1) out.push(m[1]);
        }
        if (!out.length) throw new Error('Gambar chapter tidak ditemukan (mungkin chapter premium/terkunci): ' + url);
        return out;
    },
};
