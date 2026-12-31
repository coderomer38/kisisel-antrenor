// Satış ayarları tek yerde. Numarayı değiştirince sw.js içindeki sürümü de artır.
// whatsapp: müşterilerin yazacağı numara, 90 ile başlar, boşluksuz. adres: uygulamanın yeni adresi.
window.AYAR = { whatsapp: '905511901939', adres: 'https://kisisel-antrenor.pages.dev/' };
// Ücretli paket ve fiyatlar GitHub Pages'te kapalı kalır, orada ticari kullanım yasak.
AYAR.satis = !!(AYAR.whatsapp && AYAR.adres && location.origin === new URL(AYAR.adres).origin);
AYAR.eski = !!AYAR.adres && location.hostname.endsWith('.github.io');
