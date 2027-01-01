// Satış ayarları tek yerde. Numarayı değiştirince sw.js içindeki sürümü de artır.
// whatsapp: müşterilerin yazacağı numara, 90 ile başlar, boşluksuz. adres: uygulamanın yeni adresi.
window.AYAR = { whatsapp: '905511901939', adres: 'https://kisisel-antrenor.pages.dev/' };
// Ücretli paket ve fiyatlar GitHub Pages'te kapalı kalır, orada ticari kullanım yasak.
AYAR.satis = !!(AYAR.whatsapp && AYAR.adres && location.origin === new URL(AYAR.adres).origin);
AYAR.eski = !!AYAR.adres && location.hostname.endsWith('.github.io');
// Google Play sürümü. Play kuralları gereği orada satış düğmesi ve satış numarası gösterilmez.
// Android paketi her açılışta adrese magaza=1 ekler. Web sürümünü etkilememesi için yalnızca o sekmede hatırlanır.
AYAR.magaza = /[?&]magaza=1\b/.test(location.search);
try { if (AYAR.magaza) sessionStorage.setItem('magaza', '1'); else AYAR.magaza = sessionStorage.getItem('magaza') === '1'; } catch (_) {}
// Hesap sunucusu (Supabase, Frankfurt). Bu anahtar herkese açıktır, veriyi tablolardaki erişim kuralları korur.
// Canlı adreste kapalı: onay e-postaları şimdilik herkese gitmiyor. Açmak için 'kisisel-antrenor.pages.dev' koşulunu buradan ve sw.js'den kaldır,
// gizlilik sayfasının hesaplı hâlini ve hesap-sil.html'i geri getir. Önizleme adreslerinde açıktır.
AYAR.sb = AYAR.eski || location.hostname === 'kisisel-antrenor.pages.dev' ? null : { url: 'https://efgdlqnrsicxodujkrkk.supabase.co', key: 'sb_publishable_eRMEPQ0bBLB2YPmox2_0fQ_V3ng4aTo' };
