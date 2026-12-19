// ID: ext_mgkomik_test
// NAME: MGKomik TES
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #FF5252
// ICON: https://one.mgkomik.to/wp-content/uploads/2021/04/cropped-Retina-Logo-e1667188792992-1-192x192.png
// REFERER: https://one.mgkomik.to/

var KonmikExtension = {
  async getList(page, query, filters) {
    var card = function (id, title) {
      return { id: id, title: title, cover_url: '', latest_chapter: '', rating: '-', views: '-' };
    };

    // Langkah 1: tanpa jaringan. Kalau kartu ini muncul, skrip berhasil dimuat dan dijalankan.
    if (!query || query.trim().toLowerCase() !== 'tes') {
      return { manga_list: [card('tes1', 'TES 1 OK: skrip jalan (ketik "tes" di kolom cari untuk tes jaringan)')] };
    }

    // Langkah 2: tes jaringan, hasilnya ditampilkan sebagai judul kartu.
    try {
      var res = await fetch('https://one.mgkomik.to/search/?order=latest', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          'Referer': 'https://one.mgkomik.to/'
        }
      });
      var html = await res.text();
      var n = (html.match(/<article class="card"/g) || []).length;
      return { manga_list: [
        card('tes2', 'TES 2: status=' + res.status + ' panjang=' + html.length + ' kartu=' + n),
        card('tes3', 'Awal HTML: ' + html.substring(0, 70).replace(/\s+/g, ' '))
      ] };
    } catch (e) {
      return { manga_list: [card('tes4', 'TES 2 ERROR: ' + String(e && e.message ? e.message : e))] };
    }
  },

  async getDetail(slug) {
    throw new Error('ekstensi tes');
  },

  async getChapterImages(endpoint) {
    return [];
  }
};
