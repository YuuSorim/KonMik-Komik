// ID: ext_mgkomik_test
// NAME: MGKomik TES
// TYPE: comic
// VERSION: 1.0.2
// COLOR: #FF5252
// ICON: https://softkomik.app/icon.jpg
// REFERER: https://softkomik.app/

var KonmikExtension = {
  async getList(page, query, filters) {
    var card = function (id, title) {
      return { id: id, title: title, cover_url: '', latest_chapter: '', rating: '-', views: '-' };
    };
    var q = (query || '').trim();

    // Ketik alamat lengkap (diawali http) di kolom cari, mis. https://westmanga.me/
    if (!/^https?:\/\//i.test(q)) {
      return { manga_list: [card('t0', 'Ketik alamat situs lengkap (https://...) di kolom cari untuk menguji')] };
    }

    var t0 = Date.now();
    try {
      var p = fetch(q, { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' } });
      if (typeof setTimeout === 'function') {
        var timeout = new Promise(function (resolve, reject) {
          setTimeout(function () { reject(new Error('TIMEOUT 20 detik')); }, 20000);
        });
        p = Promise.race([p, timeout]);
      }
      var res = await p;
      var body = await res.text();
      return { manga_list: [
        card('r1', 'OK status=' + res.status + ' panjang=' + body.length + ' waktu=' + (Date.now() - t0) + 'ms'),
        card('r2', 'Awal: ' + body.substring(0, 70).replace(/\s+/g, ' '))
      ] };
    } catch (e) {
      return { manga_list: [card('r3', 'GAGAL (' + (Date.now() - t0) + 'ms): ' + String(e && e.message ? e.message : e))] };
    }
  },
  async getDetail(slug) { throw new Error('ekstensi tes'); },
  async getChapterImages(endpoint) { return []; }
};
