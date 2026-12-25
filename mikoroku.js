// ID: ext_mikoroku
// NAME: Mikoroku (ID)
// TYPE: comic
// VERSION: 1.2.4
// COLOR: #C9A0FF
// ICON: https://www.google.com/s2/favicons?domain=mikoroku.com&sz=64
// REFERER: https://mikoroku.com/

// Sumber data: Firestore REST API milik Mikoroku (proyek "mikoroku").
// Catatan: jatah baca Firestore gratis bisa habis (HTTP 429). Kalau muncul
// error "kuota", coba lagi setelah reset harian (sekitar 15:00 WIB).

const FS = 'https://firestore.googleapis.com/v1/projects/mikoroku/databases/(default)/documents';
const PAGE_SIZE = 24;
const LIST_FIELDS = ['id', 'slug', 'title', 'altTitle', 'cover', 'lastChapter', 'rating', 'type',
    'genres', 'tags', 'femaleTags', 'maleTags', 'isDraft', 'isCatalogTombstone', 'latestUpdate', 'updatedAt',
    'covers', 'chapterCount', 'source', 'origin'];
function selectFields() {
    return { fields: LIST_FIELDS.map(function (f) { return { fieldPath: f }; }) };
}
const QUOTA_MSG = 'Jatah baca database Mikoroku sedang habis (429). Ini dari sisi situs, bukan ekstensi. Coba lagi nanti.';
const CACHE_MS = 10 * 60 * 1000;
const _cache = {};
const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Referer': 'https://mikoroku.com/',
};

// Komik dengan genre/tag ini tidak ditampilkan sama sekali.
const BLOCKED = /lolicon|\bloli\b|shotacon|\bshota\b|underage|child/i;

// ---------- Helper Firestore ----------

// Ubah nilai Firestore ({stringValue: ...}) menjadi nilai JS biasa.
function fv(v) {
    if (v === undefined || v === null) return undefined;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fv);
    if ('mapValue' in v) return unwrap(v.mapValue.fields || {});
    return undefined;
}

function unwrap(fields) {
    const out = {};
    for (const k of Object.keys(fields || {})) out[k] = fv(fields[k]);
    return out;
}

async function fsRequest(url, options) {
    const key = url + '|' + ((options && options.body) || '');
    const hit = _cache[key];
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.v;
    const v = await fsRequestRaw(url, options);
    _cache[key] = { t: Date.now(), v: v };
    return v;
}

// Pembaca JSON buatan sendiri: dipakai kalau JSON.parse bawaan aplikasi gagal. Toleran terhadap
// NaN/Infinity, koma di akhir, dan karakter kontrol mentah di dalam string.
function slowParse(src) {
    src = String(src);
    const n = src.length;
    let i = 0;
    function fail(msg) {
        throw new Error('JSON ' + msg + ' @' + i + ': ' + JSON.stringify(src.slice(Math.max(0, i - 30), i + 30)));
    }
    function ws() {
        while (i < n) {
            const c = src.charCodeAt(i);
            if (c === 32 || c === 9 || c === 10 || c === 13 || c === 0xFEFF || c === 0xA0 || c === 0x2028 || c === 0x2029) i++;
            else break;
        }
    }
    // Tanda kutip dianggap penutup string hanya kalau diikuti struktur JSON yang masuk akal.
    // Aplikasi kadang menyerahkan teks dengan \" yang sudah menjadi " polos di dalam string.
    function isTerminator(pos, isKey) {
        const after = src.slice(pos + 1, pos + 90);
        const m = /^\s*([,}\]:])/.exec(after);
        if (!m) return false;
        if (m[1] === ':') return isKey;
        if (m[1] !== ',') return !isKey;
        if (isKey) return false;
        return /^\s*,\s*(?:"[A-Za-z_$][\w$]*"\s*:|[\{\[])/.test(after);
    }
    function str(isKey) {
        i++; // lewati tanda kutip pembuka
        let out = '';
        let start = i;
        while (i < n) {
            const c = src.charAt(i);
            if (c === '"') {
                if (isTerminator(i, isKey)) { out += src.slice(start, i); i++; return out; }
                i++; // tanda kutip di dalam teks: ikut sebagai karakter biasa
                continue;
            }
            if (c === '\\') {
                out += src.slice(start, i);
                i++;
                const e = src.charAt(i);
                if (e === 'n') out += '\n';
                else if (e === 't') out += '\t';
                else if (e === 'r') out += '\r';
                else if (e === 'b') out += '\b';
                else if (e === 'f') out += '\f';
                else if (e === 'u') {
                    const hex = src.slice(i + 1, i + 5);
                    if (/^[0-9a-fA-F]{4}$/.test(hex)) { out += String.fromCharCode(parseInt(hex, 16)); i += 4; }
                    else out += 'u';
                } else out += e; // \" \\ \/ dan lainnya
                i++;
                start = i;
                continue;
            }
            i++;
        }
        fail('string tidak ditutup');
    }
    function val() {
        ws();
        const c = src.charAt(i);
        if (c === '{') {
            i++;
            const o = {};
            ws();
            if (src.charAt(i) === '}') { i++; return o; }
            for (;;) {
                ws();
                if (src.charAt(i) === '}') { i++; return o; } // koma di akhir
                if (src.charAt(i) !== '"') fail('kunci objek diharapkan');
                const k = str(true);
                ws();
                if (src.charAt(i) !== ':') fail("':' diharapkan");
                i++;
                o[k] = val();
                ws();
                const d = src.charAt(i);
                if (d === ',') { i++; continue; }
                if (d === '}') { i++; return o; }
                fail("',' atau '}' diharapkan");
            }
        }
        if (c === '[') {
            i++;
            const a = [];
            ws();
            if (src.charAt(i) === ']') { i++; return a; }
            for (;;) {
                ws();
                if (src.charAt(i) === ']') { i++; return a; }
                a.push(val());
                ws();
                const d = src.charAt(i);
                if (d === ',') { i++; continue; }
                if (d === ']') { i++; return a; }
                fail("',' atau ']' diharapkan");
            }
        }
        if (c === '"') return str(false);
        const rest = src.slice(i, i + 12);
        if (rest.indexOf('true') === 0) { i += 4; return true; }
        if (rest.indexOf('false') === 0) { i += 5; return false; }
        if (rest.indexOf('null') === 0) { i += 4; return null; }
        if (rest.indexOf('NaN') === 0) { i += 3; return NaN; }
        if (rest.indexOf('-Infinity') === 0) { i += 9; return -Infinity; }
        if (rest.indexOf('Infinity') === 0) { i += 8; return Infinity; }
        const m = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(src.slice(i, i + 40));
        if (m) { i += m[0].length; return parseFloat(m[0]); }
        fail('nilai tidak dikenal');
    }
    const result = val();
    return result;
}

// Parser longgar: coba beberapa cara, lalu selamatkan data per baris/dokumen.
function tryParse(text) {
    const attempts = [
        function (t) { return JSON.parse(t); },
        function (t) { return JSON.parse(t.replace(/[\u0000-\u001f]/g, ' ')); },
        function (t) { return JSON.parse(t.replace(/[^\x20-\x7e]/g, ' ')); },
        function (t) { return slowParse(t); },
    ];
    let lastErr = '';
    for (let i = 0; i < attempts.length; i++) {
        try { return { ok: true, v: attempts[i](String(text)) }; } catch (e) { lastErr = String((e && e.message) || e); }
    }
    return { ok: false, err: lastErr };
}

function parseSegments(text, marker, tailCut) {
    const parts = String(text).split(marker);
    const out = [];
    let failed = 0;
    for (let i = 1; i < parts.length; i++) {
        const seg = (marker + parts[i]).replace(/[,\]\s]+$/, '');
        let r = tryParse(seg);
        if (!r.ok && tailCut) {
            const m = seg.match(/^[\s\S]*?"updateTime":"[^"]*"\}/);
            if (m) r = tryParse(m[0]);
        }
        if (r.ok) out.push(r.v); else failed++;
    }
    out._failed = failed;
    return out;
}

let _lastParseError = '';
function parseJsonLoose(text) {
    const r = tryParse(text);
    if (r.ok) return r.v;
    _lastParseError = r.err;
    const t = String(text);
    // Hasil runQuery: array baris {"document":{...}}
    if (t.indexOf('{"document":{"name"') >= 0) {
        const rows = parseSegments(t, '{"document":{"name"');
        // marker dipotong: isi baris sudah memuat awalan lengkap
        if (rows.length) return rows;
    }
    // Hasil list dokumen: {"documents":[{"name":...},...]}
    if (t.indexOf('"documents"') >= 0) {
        const docs = parseSegments(t, '{"name":"projects/', true);
        if (docs.length) {
            const tk = t.match(/"nextPageToken":"([^"]+)"/);
            return { documents: docs, nextPageToken: tk ? tk[1] : undefined };
        }
    }
    throw new Error('parse gagal: ' + _lastParseError);
}

async function fsRequestRaw(url, options) {
    const opts = Object.assign({ headers: Object.assign({}, headers, { 'Accept': 'application/json' }) }, options || {});
    if (opts.body) opts.headers['Content-Type'] = 'application/json';
    const res = await fetch(url, opts);
    let text = await res.text();
    if (text && text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    if (res.status === 429) {
        throw new Error(QUOTA_MSG);
    }
    if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + String(text).slice(0, 200));
    try {
        return parseJsonLoose(text);
    } catch (e) {
        throw new Error('Respons bukan JSON (status ' + res.status + ', ' + String(text).length + ' karakter). ' + String((e && e.message) || e).slice(0, 220));
    }
}

async function runQuery(structuredQuery) {
    const data = await fsRequest(FS + ':runQuery', {
        method: 'POST',
        body: JSON.stringify({ structuredQuery }),
    });
    const docs = [];
    if (!Array.isArray(data)) {
        throw new Error('Respons runQuery tidak terduga: ' + JSON.stringify(data).slice(0, 300));
    }
    for (const row of data) {
        if (row.error) {
            if (row.error.code === 429 || row.error.status === 'RESOURCE_EXHAUSTED') throw new Error(QUOTA_MSG);
            throw new Error('Firestore: ' + JSON.stringify(row.error).slice(0, 300));
        }
        if (row.document) {
            const dd = unwrap(row.document.fields);
            dd._id = String(row.document.name || '').split('/').pop();
            docs.push(dd);
        }
    }
    docs._rows = data.length;
    return docs;
}

// Diagnosa: dipakai saat daftar kosong supaya penyebabnya kelihatan.
function explainEmpty(docs) {
    if (!docs.length) {
        return 'Server mengembalikan 0 dokumen (baris: ' + docs._rows + ').';
    }
    const d = docs[0] || {};
    return 'Server mengembalikan ' + docs.length + ' dokumen, semua tersaring. Contoh pertama: type=' +
        d.type + ', isDraft=' + d.isDraft + ', tombstone=' + d.isCatalogTombstone +
        ', title=' + d.title + ', genres=' + JSON.stringify(d.genres || []).slice(0, 120);
}

// ---------- Helper umum ----------

function isAllowed(d) {
    if (!d || d.isCatalogTombstone || d.isDraft) return false;
    if (!d.title) return false;
    if (d.type && String(d.type).toLowerCase() !== 'manga') return false;
    const labels = [].concat(d.genres || [], d.tags || [], d.femaleTags || [], d.maleTags || []);
    for (const l of labels) {
        if (BLOCKED.test(String(l))) return false;
    }
    return true;
}

function toItem(d) {
    return {
        id: d._id || d.slug || d.id,
        title: String(d.title).trim(),
        cover_url: (d.covers && d.covers[0]) || d.cover || '',
        latest_chapter: d.lastChapter ? 'Ch. ' + d.lastChapter : '',
        rating: d.rating != null ? String(d.rating) : '-',
        views: '-',
    };
}

function stripHtml(s) {
    if (!s) return '';
    return String(s)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function formatDate(ms) {
    const n = Number(ms);
    if (!n) return '-';
    const d = new Date(n);
    const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
}

function titleCase(s) {
    return s.replace(/\S+/g, function (w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); });
}

function prefixQuery(q, limit, offset) {
    return {
        select: selectFields(),
        from: [{ collectionId: 'manga' }],
        where: {
            compositeFilter: {
                op: 'AND',
                filters: [
                    { fieldFilter: { field: { fieldPath: 'title' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: q } } },
                    { fieldFilter: { field: { fieldPath: 'title' }, op: 'LESS_THAN_OR_EQUAL', value: { stringValue: q + '\uf8ff' } } },
                ],
            },
        },
        orderBy: [{ field: { fieldPath: 'title' }, direction: 'ASCENDING' }],
        limit: limit,
        offset: offset,
    };
}

function sortQuery(field, limit, offset) {
    return {
        select: selectFields(),
        from: [{ collectionId: 'manga' }],
        orderBy: [{ field: { fieldPath: field }, direction: 'DESCENDING' }],
        limit: limit,
        offset: offset,
    };
}

// ---------- Sumber bab cadangan: blog Blogger (mikodrive.my.id) ----------

const BLOG = 'https://www.mikodrive.my.id';

function normTitle(t) {
    return String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function bloggerText(url) {
    const res = await fetch(url, { headers: headers });
    if (!res.ok) throw new Error('Blogger HTTP ' + res.status);
    return await res.text();
}

function unescapeJsonText(t) {
    return String(t).replace(/\\u0026/g, '&').replace(/\\u003d/g, '=').replace(/\\u003c/g, '<').replace(/\\u003e/g, '>').replace(/\\\//g, '/');
}

function decodeJsonString(raw) {
    try { return JSON.parse('"' + raw + '"'); } catch (e) { return String(raw).replace(/\\"/g, '"'); }
}

// Pecah teks feed Blogger menjadi entri tanpa JSON.parse (respons bisa sangat besar).
function bloggerEntries(text) {
    const re = /"id"\s*:\s*\{\s*"\$t"\s*:\s*"tag:blogger\.com,1999:blog-\d+\.post-(\d+)"\s*\}/g;
    const marks = [];
    let m;
    while ((m = re.exec(text)) !== null) marks.push({ pid: m[1], at: m.index });
    const out = [];
    for (let i = 0; i < marks.length; i++) {
        const seg = text.slice(marks[i].at, i + 1 < marks.length ? marks[i + 1].at : text.length);
        const tm = seg.match(/"title"\s*:\s*\{[^{}]*?"\$t"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        const pm = seg.match(/"published"\s*:\s*\{\s*"\$t"\s*:\s*"([^"]+)"/);
        out.push({
            pid: marks[i].pid,
            title: tm ? decodeJsonString(tm[1]) : '',
            published: pm ? pm[1] : '',
        });
    }
    return out;
}

// Ambil URL gambar dari tag <img> di teks feed (tanpa JSON.parse).
function bloggerImagesFromText(text) {
    const out = [];
    const seen = {};
    const tags = String(text).match(/<img\b[^>]*>/gi) || [];
    for (const tag of tags) {
        const m = tag.match(/\bsrc=\\*["']([^"'\\\s>]+)/i);
        if (!m) continue;
        const u = unescapeJsonText(m[1]);
        if (!seen[u]) { seen[u] = true; out.push(u); }
    }
    return out;
}

// Pola pencocokan judul: tanda bintang (judul disensor, mis. "S*x") cocok dengan satu huruf apa saja.
function titleMatcher(comicTitle) {
    const k = String(comicTitle || '').toLowerCase().replace(/\*/g, '\u0001').replace(/[^a-z0-9\u0001]/g, '');
    if (!k) return null;
    return new RegExp('^' + k.replace(/\u0001/g, '[a-z]'));
}

// Kata kunci pencarian Blogger: beberapa varian untuk judul bersensor.
function searchQueries(comicTitle) {
    const t = String(comicTitle || '').trim();
    if (t.indexOf('*') < 0) return [t];
    const withE = t.replace(/\*/g, 'e');
    const withoutCensored = t.split(/\s+/).filter(function (w) { return w.indexOf('*') < 0; }).join(' ');
    const out = [withE];
    if (withoutCensored && withoutCensored !== withE) out.push(withoutCensored);
    return out;
}

// Ambil daftar bab komik dari Blogger berdasarkan judulnya. info (opsional) diisi catatan teknis.
async function bloggerChapters(comicTitle, info) {
    const matcher = titleMatcher(comicTitle);
    if (!matcher) return [];
    const queries = searchQueries(comicTitle);
    for (let qi = 0; qi < queries.length; qi++) {
        const found = [];
        const seen = {};
        let fetched = 0;
        for (let page = 0; page < 8; page++) {
            const url = BLOG + '/feeds/posts/summary?alt=json-in-script&max-results=50&start-index=' + (page * 50 + 1) +
                '&q=' + encodeURIComponent(queries[qi]) + '&callback=cb';
            const text = await bloggerText(url);
            const entries = bloggerEntries(text);
            fetched += entries.length;
            for (const e of entries) {
                if (!matcher.test(normTitle(e.title))) continue; // judul bab harus diawali judul komik
                if (seen[e.pid]) continue;
                seen[e.pid] = true;
                const nm = e.title.match(/chapter\s*([0-9]+(?:\.[0-9]+)?)/i) || e.title.match(/(?:bab|ch\.?|ep(?:isode)?)\s*([0-9]+(?:\.[0-9]+)?)/i);
                const num = nm ? parseFloat(nm[1]) : NaN;
                found.push({ id: 'bl|' + e.pid, title: nm ? 'Chapter ' + nm[1] : e.title, num: num, published: e.published });
            }
            if (entries.length < 50) break;
        }
        if (info) info.push('q="' + queries[qi].slice(0, 40) + '" entri=' + fetched + ' cocok=' + found.length);
        if (found.length === 0) continue;
        found.sort(function (a, b) {
            if (!isNaN(a.num) && !isNaN(b.num) && a.num !== b.num) return b.num - a.num;
            return a.published < b.published ? 1 : -1;
        });
        return found.map(function (c) {
            return { id: c.id, title: c.title, endpoint: c.id, date: c.published ? formatDate(Date.parse(c.published)) : '-' };
        });
    }
    return [];
}

// ---------- Ekstensi ----------

var KonmikExtension = {
    async getList(page, query, filters) {
        page = page || 1;
        const offset = (page - 1) * PAGE_SIZE;
        const q = (query || '').trim();

        if (q) {
            // 1) Pencarian awalan judul (huruf awal tiap kata kapital).
            let docs = await runQuery(prefixQuery(titleCase(q), PAGE_SIZE, offset));
            let list = docs.filter(isAllowed).map(toItem);
            if (list.length > 0 || page > 1) return { manga_list: list };

            // 2) Cadangan: cari kata di judul/judul alternatif dari 300 komik terbaru.
            const recent = await runQuery(sortQuery('latestUpdate', 300, 0));
            const needle = q.toLowerCase();
            list = recent
                .filter(isAllowed)
                .filter(function (d) {
                    return String(d.title).toLowerCase().includes(needle) ||
                        String(d.altTitle || '').toLowerCase().includes(needle);
                })
                .slice(0, PAGE_SIZE)
                .map(toItem);
            return { manga_list: list };
        }

        const sort = filters && filters.sort === 'popular' ? 'rating' : 'latestUpdate';
        const docs = await runQuery(sortQuery(sort, PAGE_SIZE, offset));
        const out = docs.filter(isAllowed).map(toItem);
        if (out.length === 0 && page === 1) throw new Error(explainEmpty(docs));
        return { manga_list: out };
    },

    async getDetail(slug) {
        try {
            return await KonmikExtension._getDetail(slug);
        } catch (e) {
            const msg = String((e && e.message) || e);
            if (msg.indexOf('Jatah baca') === 0) throw e; // kuota: tampilkan apa adanya
            return {
                title: slug, cover_url: '', author: '-', artist: '-', rating: '-', views: '-', genres: [], chapters: [],
                description: '[Info teknis] Gagal memuat detail: ' + msg.slice(0, 300),
            };
        }
    },

    async _getDetail(slug) {
        if (slug.startsWith('http')) {
            slug = slug.replace(/\/+$/, '').split('/').pop();
        }
        const safeSlug = encodeURIComponent(slug);
        const doc = await fsRequest(FS + '/manga/' + safeSlug);
        const d = unwrap(doc.fields);

        // Ambil semua bab (maks. 300 per halaman, ikuti nextPageToken).
        const raw = [];
        const seenIds = {};
        let chapterError = '';
        try {
            let token = '';
            for (let i = 0; i < 20; i++) {
                const url = FS + '/manga/' + safeSlug + '/chapters?pageSize=300&mask.fieldPaths=title&mask.fieldPaths=order&mask.fieldPaths=date&mask.fieldPaths=isDraft' +
                    (token ? '&pageToken=' + encodeURIComponent(token) : '');
                const data = await fsRequest(url);
                for (const c of (data.documents || [])) {
                    const f = unwrap(c.fields);
                    const cid = c.name.split('/').pop();
                    if (f.isDraft || seenIds[cid]) continue;
                    seenIds[cid] = true;
                    raw.push({ cid: cid, f: f });
                }
                token = data.nextPageToken;
                if (!token) break;
            }
        } catch (e) {
            chapterError = String((e && e.message) || e);
            if (chapterError.indexOf('Jatah baca') === 0) throw e; // kuota: tampilkan apa adanya
        }

        const numOf = function (c) {
            if (c.f.order != null && !isNaN(Number(c.f.order))) return Number(c.f.order);
            const n = parseFloat(c.cid);
            return isNaN(n) ? 0 : n;
        };
        raw.sort(function (a, b) { return numOf(b) - numOf(a); }); // terbaru dulu

        const chapters = raw.map(function (c) {
            const id = slug + '|' + c.cid;
            return {
                id: id,
                title: c.f.title || ('Chapter ' + c.cid),
                endpoint: id,
                date: formatDate(c.f.date),
            };
        });

        const note = [];
        if (chapters.length === 0 && d.title) {
            try {
                const bl = await bloggerChapters(d.title, note);
                for (const c of bl) chapters.push(c);
            } catch (e) {
                note.push('Blogger error: ' + String((e && e.message) || e).slice(0, 160));
            }
        }
        const info = chapters.length === 0
            ? '[Info teknis] Bab 0. Firebase chapterCount=' + d.chapterCount + (chapterError ? ', error=' + chapterError.slice(0, 120) : '') +
              (note.length ? '; ' + note.join('; ') : '') + '\n\n'
            : '';

        return {
            title: d.title || slug,
            cover_url: (d.covers && d.covers[0]) || d.cover || '',
            description: info + (stripHtml(d.desc) || 'Tidak ada deskripsi.'),
            author: d.author || '-',
            artist: d.artist || d.author || '-',
            rating: d.rating != null ? String(d.rating) : '-',
            views: '-',
            genres: d.genres || [],
            chapters: chapters,
        };
    },

    async getChapterImages(endpoint) {
        if (String(endpoint).indexOf('bl|') === 0) {
            const pid = String(endpoint).slice(3);
            const text = await bloggerText(BLOG + '/feeds/posts/default/' + pid + '?alt=json-in-script&callback=cb');
            const imgs = bloggerImagesFromText(text);
            if (!imgs.length) throw new Error('Tidak ada gambar di bab ini (Blogger)');
            return imgs;
        }
        const parts = String(endpoint).split('|');
        const slug = parts[0];
        const cid = parts.slice(1).join('|');
        const doc = await fsRequest(FS + '/manga/' + encodeURIComponent(slug) + '/chapters/' + encodeURIComponent(cid));
        const f = unwrap(doc.fields);
        return (f.images || []).filter(function (u) { return typeof u === 'string' && u.length > 0; });
    },
};
