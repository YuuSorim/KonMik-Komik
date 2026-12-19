// ID: ext_mgkomik_test
// NAME: MGKomik TES
// TYPE: comic
// VERSION: 1.0.1
// COLOR: #FF5252
// ICON: https://one.mgkomik.to/wp-content/uploads/2021/04/cropped-Retina-Logo-e1667188792992-1-192x192.png
// REFERER: https://one.mgkomik.to/

var KonmikExtension = {
  async getList(page, query, filters) {
    var card = function (id, title) {
      return { id: id, title: title, cover_url: '', latest_chapter: '', rating: '-', views: '-' };
    };
    var q = (query || '').trim().toLowerCase();

    var tests = {
      a: { url: 'https://raw.githubusercontent.com/Faaizhamdhy/KonMIk-Extension-/main/webtoon.js', headers: {} },
      b: { url: 'https://one.mgkomik.to/', headers: {} },
      c: { url: 'https://one.mgkomik.to/search/?order=latest', headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36', 'Referer': 'https://one.mgkomik.to/' } },
      d: { url: 'https://id.mgkomik.cc/', headers: {} },
      e: { url: 'https://softkomik.app/', headers: {} }
    };

    if (!tests[q]) {
      return { manga_list: [card('t0', 'Ketik huruf a / b / c / d / e di kolom cari untuk tes jaringan')] };
    }

    var t = tests[q];
    try {
      var p = fetch(t.url, { headers: t.headers });
      if (typeof setTimeout === 'function') {
        var timeout = new Promise(function (resolve, reject) {
          setTimeout(function () { reject(new Error('TIMEOUT 20 detik, tidak ada respons')); }, 20000);
        });
        p = Promise.race([p, timeout]);
      }
      var res = await p;
      var body = await res.text();
      return { manga_list: [
        card('r1', q + ': status=' + res.status + ' panjang=' + body.length),
        card('r2', q + ' awal: ' + body.substring(0, 70).replace(/\s+/g, ' '))
      ] };
    } catch (e) {
      return { manga_list: [card('r3', q + ' ERROR: ' + String(e && e.message ? e.message : e))] };
    }
  },

  async getDetail(slug) { throw new Error('ekstensi tes'); },
  async getChapterImages(endpoint) { return []; }
};
