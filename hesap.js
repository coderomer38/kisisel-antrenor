/* ---- Hesap ve eşitleme ----
   Uygulama hesapsız ve internetsiz tam çalışır. Hesap açılıp eşitlemeye onay verilirse her profil
   Supabase'de bir satır olarak tutulur (tablolar: supabase/hesap.sql). Sağlık taraması yanıtları hiç gönderilmez.
   Ana betikten önce yüklenir, onun değişkenlerini (S, render...) çalışırken kullanır. */
window.HS = (() => {
  const CFG = window.AYAR?.sb, OTURUM = 'pt-v2-oturum', MKEY = 'pt-v2-hesap', AYARPID = '_ayar';
  const D = document, el = s => D.querySelector(s);
  let c = null, u = null, view = 'giris', err = '', info = '', mail = '', busy = false, google = false, arm = '', online = '', timer = null, running = false, again = false, loading = null;
  // Cihazdaki eşitleme defteri. b: son eşitlenen hâl (h özet, v sürüm), skip: hesaba taşınmamış profiller,
  // pend: kabul bekleyen davetler, dv: antrenör bağlantıları, rp: işlenmiş öğrenci raporları
  const bos = () => ({ uid: '', h: null, b: {}, skip: [], pend: {}, dv: [], iv: {}, rp: {}, son: 0 });
  let M = bos();
  try { M = { ...M, ...JSON.parse(localStorage.getItem(MKEY) || '{}') }; } catch (_) {}
  const keep = () => { try { localStorage.setItem(MKEY, JSON.stringify(M)); } catch (_) {} };
  const hasSession = () => { try { return !!localStorage.getItem(OTURUM); } catch (_) { return false; } };
  const hash = t => { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const x = t.charCodeAt(i); a = (a * 33) ^ x; b = (b * 31) ^ x; } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + t.length; };
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(D.activeElement?.tagName) || !!el('#live')?.open || !!el('#demo')?.open;
  const mesgul = () => !!draft || !!inc || !!el('#live')?.open;
  const draw = () => { if (tab === 'hesap' && !inc) render(); };
  const syncOn = () => !!(u && M.h?.onay_at);

  const HATA = {
    invalid_credentials: 'E-posta veya şifre yanlış.', email_not_confirmed: 'E-postanı henüz onaylamadın. Gelen kutundaki linke dokun.',
    user_already_exists: 'Bu e-postayla bir hesap var. Giriş yap.', email_exists: 'Bu e-postayla bir hesap var. Giriş yap.',
    weak_password: 'Şifre çok kolay. En az 8 karakterlik başka bir şifre dene.', same_password: 'Yeni şifre eskisinden farklı olmalı.',
    over_email_send_rate_limit: 'Çok fazla e-posta istendi. Bir saat sonra tekrar dene.', over_request_rate_limit: 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar dene.',
    email_address_not_authorized: 'Deneme sürümünde bu adrese e-posta gönderilemiyor.', email_address_invalid: 'Bu e-posta adresi geçerli değil.', validation_failed: 'E-posta adresini kontrol et.',
    otp_expired: 'Linkin süresi dolmuş veya daha önce kullanılmış. Yenisini iste.', signup_disabled: 'Yeni kayıt şu an kapalı.'
  };
  const hata = e => HATA[e?.code] || (e?.name === 'AuthRetryableFetchError' || /fetch|network/i.test(e?.message || '') || !navigator.onLine ? 'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.' : 'İşlem tamamlanamadı. Biraz sonra tekrar dene.');

  function load() {
    if (c) return Promise.resolve(c);
    return loading ||= new Promise((ok, no) => {
      const s = D.createElement('script'); s.src = 'supabase.js';
      s.onload = () => {
        c = supabase.createClient(CFG.url, CFG.key, { auth: { storageKey: OTURUM, flowType: 'implicit' } });
        // Bu geri çağrının içinde istemci beklenirse kilitlenir, işi bir sonraki tura bırak.
        c.auth.onAuthStateChange((ev, ses) => setTimeout(() => {
          if (ev === 'PASSWORD_RECOVERY') { view = 'yeni'; err = ''; tab = 'hesap'; }
          if (ses?.user) enter(ses.user);
          else if (ev === 'SIGNED_OUT' && u) { u = null; view = 'giris'; render(); }
        }, 0));
        ok(c);
      };
      s.onerror = () => { loading = null; s.remove(); no(new Error('fetch')); };
      D.head.append(s);
    });
  }

  let entering = '';
  async function enter(user) {
    if (u?.id === user.id || entering === user.id) { if (view === 'yeni') draw(); return; }
    entering = user.id;
    try {
      let { data: h, error } = await c.from('hesap').select('rol,ad,telefon,onay_at').eq('id', user.id).maybeSingle();
      if (error) throw error;
      const meta = user.user_metadata || {};
      if (!h) {
        const yeni = { id: user.id, rol: meta.rol === 'a' || meta.rol === 'o' ? meta.rol : S.coach.on ? 'a' : 'o', ad: String(meta.ad || meta.full_name || '').slice(0, 60), telefon: phone(meta.telefon) };
        ({ data: h, error } = await c.from('hesap').insert(yeni).select('rol,ad,telefon,onay_at').single());
        if (error) throw error;
      }
      if (M.uid !== user.id) M = { ...bos(), uid: user.id, pend: M.pend, skip: S.profiles.map(p => p.id) };
      M.h = h; keep(); u = user; err = ''; info = '';
      // yeni cihaz: ilk ekranda seçim yapılmadıysa hesaptaki rol geçerli
      if (!S.role && !S.coach.on && !S.profiles.length) { S.coach.on = h.rol === 'a'; S.role = 'o'; save(); }
      if (view !== 'yeni') view = 'hesap';
      if (!typing() || tab === 'hesap') render();
      await sync();
    } catch (e) {
      // Bağlantı yoksa oturum açık kalır, kayıtlar cihazda birikir
      if (M.uid === user.id && M.h) { u = user; if (view !== 'yeni') view = 'hesap'; online = 'bekliyor'; }
      else err = hata(e);
      draw();
    } finally { entering = ''; }
  }

  /* --- Eşitleme --- */
  const GIZLI = ['screen', 'pregnant', 'cleared', 'tara'];
  const pack = p => { const o = { ...p }; GIZLI.forEach(k => delete o[k]); return o; };
  const ayarPack = () => ({ set: S.set, coach: S.coach });
  const localOf = pid => pid === AYARPID ? ayarPack() : (p => p && pack(p))(S.profiles.find(p => p.id === pid));
  const hOf = o => hash(JSON.stringify(o));
  function applyRow(pid, data) {
    if (pid === AYARPID) { S.set = cleanSet(data.set); const on = S.coach.on; S.coach = cleanCoach(data.coach); if (S.role) S.coach.on = on || (S.coach.on && !M.b[AYARPID]); loadLic(); return; }
    const i = S.profiles.findIndex(p => p.id === pid), ex = S.profiles[i];
    // Tarama yanıtları sunucuda yok: bu cihazda varsa korunur, yoksa program açılmadan yeniden sorulur
    const n = clean({ ...data, id: pid, ...(ex ? { screen: ex.screen, pregnant: ex.pregnant, cleared: ex.cleared, tara: ex.tara } : { screen: [], pregnant: false, cleared: false, tara: true }) });
    if (ex) S.profiles[i] = n; else S.profiles.push(n);
  }
  // iki cihazda birden değiştiyse: kayıtlar birleşir, diğer alanlarda bu cihaz geçerli
  function mergeRow(pid, data) {
    const p = S.profiles.find(x => x.id === pid); if (!p) return;
    const r = clean({ ...data, id: pid }), lk = l => l.date + '|' + l.title, wk = w => w.date;
    const uni = (a, b, k) => { const s = new Set(a.map(k)); return a.concat(b.filter(x => !s.has(k(x)))).sort((x, y) => trDate(x.date) - trDate(y.date)); };
    p.logs = uni(p.logs, r.logs, lk); p.weights = uni(p.weights, r.weights, wk); p.pain = { ...r.pain, ...p.pain };
    if (r.c.pay.length > p.c.pay.length) { p.c.pay = r.c.pay; p.c.until = r.c.until; }
    p.c.inv = r.c.inv || p.c.inv;
  }
  async function sync() {
    clearTimeout(timer); timer = null;
    if (!syncOn() || !storageOk) return;
    if (running) { again = true; return; }
    if (mesgul()) { dirty(); return; }
    running = true; online = 'sürüyor'; draw();
    let changed = false;
    const uid = u.id, gone = () => u?.id !== uid || !syncOn();
    const ok = r => { if (r.error) throw r.error; return r.data; };
    try {
      const heads = ok(await c.from('kayit').select('pid,surum,silindi').limit(1000)), by = new Map(heads.map(x => [x.pid, x]));
      const want = heads.filter(x => !x.silindi && M.b[x.pid]?.v !== x.surum && !M.skip.includes(x.pid)).map(x => x.pid);
      const rows = new Map();
      for (let i = 0; i < want.length; i += 50) ok(await c.from('kayit').select('pid,surum,data').in('pid', want.slice(i, i + 50))).forEach(x => rows.set(x.pid, x));
      const dv = ok(await c.from('davet').select('antrenor,pid,kod,kabul_at'));
      const reps = dv.some(x => x.antrenor === uid && x.kabul_at) ? ok(await c.rpc('ogrenci_raporlari')) : [];
      if (gone()) return;
      if (mesgul()) { dirty(); return; }

      // 1. Sunucudan gelenleri tek seferde uygula. Arada bekleme yok, kullanıcının yeni kaydı ezilmez.
      const before = JSON.stringify(S);
      for (const pid of new Set([...by.keys(), ...Object.keys(M.b)])) {
        if (M.skip.includes(pid)) continue;
        const head = by.get(pid), row = rows.get(pid), b = M.b[pid];
        if (!head) { delete M.b[pid]; continue; }
        const L = localOf(pid), mine = !!L && !!b && hOf(L) !== b.h, theirs = b?.v !== head.surum;
        if (head.silindi) {
          if (L && !mine && b) { S.profiles = S.profiles.filter(p => p.id !== pid); if (S.cur === pid) S.cur = S.profiles[0]?.id || null; dropBackup(); }
          M.b[pid] = { h: L && (mine || !b) ? '' : 'x', v: head.surum }; continue;
        }
        if (!theirs || !row) continue;
        // b.h 'x': silindiğini biliyorduk, başka cihaz geri getirmiş
        if (!L) { const al = !b || b.h === 'x'; if (al) applyRow(pid, row.data); M.b[pid] = { h: al ? hOf(localOf(pid)) : '', v: row.surum }; continue; }
        if (pid === AYARPID ? (mine || (!b && !row.data.coach?.n && S.coach.n)) : (mine || !b)) { mergeRow(pid, row.data); M.b[pid] = { h: '', v: row.surum }; }
        else { applyRow(pid, row.data); M.b[pid] = { h: hOf(localOf(pid)), v: row.surum }; }
      }
      for (const r of reps) {
        const p = S.profiles.find(x => x.id === r.pid && !x.k), t = hOf(r.data);
        if (!p || M.rp[r.pid] === t) continue;
        try { mergeRep(p, readRep(packRep(clean({ ...r.data, id: r.pid }), 1e4), 1e4)); M.rp[r.pid] = t; } catch (_) {}
      }
      M.dv = dv.map(x => ({ pid: x.pid, ben: x.antrenor === uid ? 'a' : 'o', ok: !!x.kabul_at }));
      M.dv.forEach(x => { if (x.ben === 'o') delete M.pend[x.pid]; });
      changed = JSON.stringify(S) !== before;
      if (changed) { if (!cur()) S.cur = S.profiles[0]?.id || null; store(); }
      keep();

      // 2. Bu cihazda değişenleri gönder. Sürüm tutmazsa araya başka cihaz girmiştir, baştan eşitle.
      const push = async (pid, data) => {
        const b = M.b[pid], h = data ? hOf(data) : 'x', row = { data, silindi: !data };
        const res = b ? ok(await c.from('kayit').update({ ...row, surum: b.v + 1 }).eq('user_id', uid).eq('pid', pid).eq('surum', b.v).select('surum'))
          : await c.from('kayit').insert({ user_id: uid, pid, ...row }).select('surum').then(r => { if (r.error?.code === '23505') return []; return ok(r); });
        if (gone()) return;
        if (!res.length) { again = true; return; }
        M.b[pid] = { h, v: res[0].surum }; keep();
      };
      for (const pid of [AYARPID, ...S.profiles.map(p => p.id)]) {
        if (gone()) return;
        const L = localOf(pid); if (!L || M.skip.includes(pid)) continue;
        if (M.b[pid]?.h !== hOf(L)) await push(pid, JSON.parse(JSON.stringify(L)));
      }
      for (const pid of Object.keys(M.b)) {
        if (gone()) return;
        if (pid === AYARPID || M.b[pid].h === 'x' || localOf(pid)) continue;
        await push(pid, null); ok(await c.from('davet').delete().eq('pid', pid));
      }
      // 3. Program linkindeki davet kodlarını kaydet
      for (const p of S.profiles) if (p.c.inv && !p.k && !dv.some(x => x.antrenor === uid && x.pid === p.id) && !M.skip.includes(p.id)) {
        if (gone()) return;
        const r = await c.from('davet').insert({ antrenor: uid, pid: p.id, kod: p.c.inv }); if (r.error && r.error.code !== '23505') throw r.error;
      }
      M.son = Date.now(); keep(); online = '';
    } catch (e) { online = navigator.onLine ? 'hata' : 'bekliyor'; }
    finally {
      running = false;
      if (again) { again = false; timer = setTimeout(sync, 1500); }
      if ((changed || tab === 'hesap') && !typing() && !draft && !inc) { week = autoWeek(cur()); render(); }
    }
  }
  // eşitleme dışı kayıt: yeniden eşitleme başlatmadan yazar
  let quiet = false;
  const store = () => { quiet = true; try { save(); } finally { quiet = false; } };
  function dirty() { if (quiet || !syncOn()) return; clearTimeout(timer); timer = setTimeout(sync, 4000); }

  /* --- Ekranlar --- */
  const btn = (k, t, cls = '') => `<button type="button" data-hs="${k}" class="${cls}" ${busy ? 'disabled' : ''}>${t}</button>`;
  const tehlike = (k, t) => btn(k, arm === k ? 'Emin misin? Tekrar bas' : t);
  const notes = () => (err ? `<p class="note" role="alert">${esc(err)}</p>` : '') + (info ? `<p role="status"><b>${esc(info)}</b></p>` : '');
  const mailF = () => field('E-posta', 'mail', mail, 'email', 'required autocomplete="email" maxlength="120" autocapitalize="none"');
  const pass = (l, a) => field(l, 'sifre', '', 'password', `required autocomplete="${a}" maxlength="72" ${a === 'new-password' ? 'minlength="8"' : ''}`);
  const gBtn = () => google ? `<div class="row">${btn('google', 'Google ile devam et')}</div>` : '';
  const skipBtn = () => u ? '' : `<div class="row">${btn('atla', 'Hesapsız devam et')}</div>`;
  const RIZA = 'Profil, antrenman, kilo, ağrı ve hassas bölge kayıtların Almanya\'daki sunucumuzda (Supabase) hesabında saklanır. Sağlık taraması ve hamilelik yanıtların gönderilmez, yalnızca bu cihazda kalır.';
  function authHtml() {
    if (view === 'yeni') return `<section class="hero"><h2>Yeni şifreni belirle</h2></section><form id="hsf" class="card">${notes()}<div class="grid">${pass('Yeni şifre (en az 8 karakter)', 'new-password')}</div><div class="row" style="margin-top:12px"><button class="primary" ${busy ? 'disabled' : ''}>Şifreyi kaydet</button></div></form>`;
    if (view === 'posta') return `<section class="hero"><h2>E-postanı kontrol et</h2><p><b>${esc(mail)}</b> adresine bir onay linki gönderdik. Linke dokununca hesabın açılır. Gelmediyse istenmeyen klasörüne de bak.</p></section><div class="card">${notes()}<div class="row">${btn('tekrar', 'Tekrar gönder')}${btn('giris', 'Giriş yap', 'primary')}</div>${skipBtn()}</div>`;
    if (view === 'unuttum') return `<section class="hero"><h2>Şifreni sıfırla</h2><p>E-postana yeni şifre belirlemen için bir link göndeririz.</p></section><form id="hsf" class="card">${notes()}<div class="grid">${mailF()}</div><div class="row"><button class="primary" ${busy ? 'disabled' : ''}>Link gönder</button>${btn('giris', 'Vazgeç')}</div></form>`;
    if (view === 'kayit') return `<section class="hero"><h2>Hesap aç</h2><p>${S.coach.on ? 'Öğrencilerin ve ödemelerin her cihazında aynı olur.' : 'Programın ve antrenmanların her cihazında aynı olur.'}</p></section><form id="hsf" class="card">${notes()}${gBtn()}
      <div class="grid"><label class="f">Hesap türü<select name="rol"><option value="o" ${S.coach.on ? '' : 'selected'}>Öğrenci</option><option value="a" ${S.coach.on ? 'selected' : ''}>Antrenör</option></select></label>${field('Ad soyad', 'ad', '', 'text', 'required maxlength="60" autocomplete="name"')}${mailF()}${pass('Şifre (en az 8 karakter)', 'new-password')}${field('Telefon (isteğe bağlı)', 'tel', '', 'tel', 'autocomplete="tel" placeholder="05xx xxx xx xx"')}</div>
      <label class="q"><input type="checkbox" name="yas" required><span>18 yaşından büyüğüm veya velimin izni var.</span></label>
      <p class="mut">Bilgilerinin nasıl kullanıldığı <a href="gizlilik" target="_blank" rel="noopener">gizlilik politikasında</a> yazar.</p>
      <div class="row"><button class="primary" ${busy ? 'disabled' : ''}>Hesap aç</button>${btn('giris', 'Zaten hesabım var')}</div></form>${skipBtn()}`;
    return `<section class="hero"><h2>Giriş yap</h2></section><form id="hsf" class="card">${notes()}${gBtn()}<div class="grid">${mailF()}${pass('Şifre', 'current-password')}</div><div class="row"><button class="primary" ${busy ? 'disabled' : ''}>Giriş yap</button>${btn('kayit', 'Hesap aç')}${btn('unuttum', 'Şifremi unuttum')}</div></form>${skipBtn()}`;
  }
  const saat = t => { const d = new Date(t); return `${d.toDateString() === new Date().toDateString() ? 'bugün' : d.toLocaleDateString('tr-TR')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function html() {
    if (!u && hasSession() && M.h && !err) return '<section class="hero"><h2>Hesabın açılıyor</h2></section>';
    if (!u || view === 'yeni') return pendNote() + authHtml();
    const n = M.skip.filter(id => S.profiles.some(p => p.id === id)).length, h = M.h;
    const durum = online === 'sürüyor' ? 'Eşitleniyor…' : online === 'bekliyor' ? 'İnternet gelince eşitlenecek. Kayıtların bu cihazda duruyor.' : online === 'hata' ? 'Eşitlenemedi. Kayıtların bu cihazda duruyor, birazdan tekrar denenecek.' : M.son ? `Son eşitleme: ${saat(M.son)}.` : '';
    const bag = M.dv.filter(x => x.ben === 'o' && x.ok).map(x => S.profiles.find(p => p.id === x.pid)).filter(Boolean);
    return `<section class="hero"><h2>${esc(h.ad || 'Hesabım')}</h2><p>${esc(u.email || '')}, ${h.rol === 'a' ? 'antrenör' : 'öğrenci'} hesabı</p></section>${notes()}
    ${!h.onay_at ? `<div class="card"><h3>Kayıtlarını hesabına taşı</h3><p>${RIZA}</p>${S.coach.on ? '<p>Öğrencilerinin bilgileri de hesabına taşınır. Taşımadan önce onlardan izin al.</p>' : ''}<p class="mut">Bu cihazdaki kopya silinmez. Onayını istediğin zaman geri alabilirsin.</p><div class="row">${btn('onay', 'Onaylıyorum, taşı', 'primary')}</div></div>`
      : `<div class="card"><h3>Eşitleme açık</h3><p>${durum}</p><div class="row">${btn('esitle', 'Şimdi eşitle')}</div>${n ? `<p><b>Bu cihazda hesabında olmayan ${n} profil var.</b> Sana aitse hesabına ekleyebilirsin.</p><div class="row">${btn('tasi', 'Hesabıma ekle', 'primary')}</div>` : ''}</div>`}
    ${pendCards()}
    ${bag.map(p => `<div class="card"><h3>Antrenörün ${esc(p.k?.n || '')} kayıtlarını görüyor</h3><p class="mut">Antrenmanların, kilon, ağrı işaretlerin ve değiştirdiğin hareketler. Kapatınca yenilerini göremez, daha önce gördükleri onda kalır.</p><div class="row"><button type="button" data-hs="kes" data-pid="${esc(p.id)}">${arm === 'kes' + p.id ? 'Emin misin? Tekrar bas' : 'Paylaşımı kapat'}</button></div></div>`).join('')}
    <form id="hsf" class="card"><h3>Bilgilerin</h3><div class="grid">${field('Ad soyad', 'ad', h.ad, 'text', 'required maxlength="60" autocomplete="name"')}${field('Telefon (isteğe bağlı)', 'tel', h.telefon ? '+' + h.telefon : '', 'tel', 'autocomplete="tel" placeholder="05xx xxx xx xx"')}</div><div class="row" style="margin-top:12px"><button class="primary" ${busy ? 'disabled' : ''}>Kaydet</button></div></form>
    <div class="card"><h3>Çıkış</h3><div class="row">${btn('cik', 'Çıkış yap')}${tehlike('ciksil', 'Çıkış yap ve bu cihazdaki kayıtları sil')}</div><p class="mut">Telefon başkasınınsa ikincisini seç. Hesabındaki kayıtlar durur.</p></div>
    <details class="card"><summary><b>Hesabı veya buluttaki kayıtları sil</b></summary>${h.onay_at ? `<p>Eşitlemeyi kapatınca buluttaki kayıtların ve antrenör bağlantıların silinir, bu cihazdakiler kalır.</p><div class="row">${tehlike('kapat', 'Eşitlemeyi kapat ve buluttakileri sil')}</div>` : ''}<p>Hesabını silince e-postan, telefonun ve buluttaki bütün kayıtların kalıcı olarak silinir. Bu cihazdaki kayıtlar kalır.</p><div class="row">${tehlike('sil', 'Hesabımı kalıcı olarak sil')}</div></details>`;
  }
  /* --- Antrenör ve öğrenci bağlantısı --- */
  const pendList = () => Object.keys(M.pend).map(id => S.profiles.find(p => p.id === id && p.k)).filter(Boolean);
  const pendNote = () => pendList().length ? '<p class="note">Antrenörünle paylaşmak için önce hesap aç veya giriş yap.</p>' : '';
  const pendCards = () => pendList().map(p => `<div class="card"><h3>${esc(p.k.n || 'Antrenörün')} antrenmanlarını canlı görsün mü?</h3><p>Yaptığın antrenmanları, kilonu, ağrı işaretlerini ve değiştirdiğin hareketleri görür. Rapor göndermen gerekmez, istediğin an kapatabilirsin.</p><div class="row">${syncOn() || !u ? `<button type="button" class="primary" data-hs="kabul" data-pid="${esc(p.id)}">Paylaş</button>` : '<span class="mut">Önce yukarıdan kayıtlarını hesabına taşı.</span>'}<button type="button" data-hs="red" data-pid="${esc(p.id)}">Şimdi değil</button></div></div>`).join('');

  const run = async f => { if (busy) return; busy = true; err = ''; info = ''; draw(); try { await f(); } catch (e) { err = hata(e); } finally { busy = false; draw(); } };
  const chk = r => { if (r.error) throw r.error; return r.data; };
  const back = () => location.origin + location.pathname;
  function forget() { M = bos(); keep(); u = null; view = 'giris'; online = ''; clearTimeout(timer); }
  function removeLocal() {
    const ids = new Set(Object.keys(M.b)); S.profiles = S.profiles.filter(p => !ids.has(p.id)); S.cur = S.profiles[0]?.id || null;
    S.coach = cleanCoach(); S.role = ''; LV = null; lvSave(); try { localStorage.removeItem(LOGKEY); } catch (_) {} dropBackup(); store();
  }
  const pendingLocal = () => S.profiles.some(p => !M.skip.includes(p.id) && M.b[p.id]?.h !== hOf(pack(p)));

  function submit(form, f) {
    if (form.id !== 'hsf') return false;
    const m = String(f.get('mail') || '').trim().toLowerCase(), pw = f.get('sifre'); if (m) mail = m;
    run(async () => {
      await load();
      if (view === 'yeni') { chk(await c.auth.updateUser({ password: pw })); view = 'hesap'; info = 'Şifren değişti.'; }
      else if (u) { const t = String(f.get('tel') || ''), tel = phone(t); if (t.trim() && !tel) { err = 'Telefon numarasını kontrol et.'; return; } M.h = chk(await c.from('hesap').update({ ad: f.get('ad').trim(), telefon: tel }).eq('id', u.id).select('rol,ad,telefon,onay_at').single()); keep(); info = 'Bilgilerin kaydedildi.'; }
      else if (view === 'unuttum') { chk(await c.auth.resetPasswordForEmail(m, { redirectTo: back() })); info = 'Bu e-postayla bir hesap varsa sıfırlama linki birkaç dakika içinde gelir.'; }
      else if (view === 'kayit') {
        const t = String(f.get('tel') || ''), tel = phone(t); if (t.trim() && !tel) { err = 'Telefon numarasını kontrol et veya boş bırak.'; return; }
        const r = chk(await c.auth.signUp({ email: m, password: pw, options: { emailRedirectTo: back(), data: { rol: f.get('rol'), ad: f.get('ad').trim(), telefon: tel } } }));
        if (!r.session && r.user && !r.user.identities?.length) { view = 'giris'; err = HATA.user_already_exists; } else if (!r.session) view = 'posta';
      }
      else { const r = await c.auth.signInWithPassword({ email: m, password: pw }); if (r.error?.code === 'email_not_confirmed') view = 'posta'; chk(r); await enter(r.data.user); }
    });
    return true;
  }
  function click(k, b) {
    const pid = b?.dataset?.pid || '';
    if (['ciksil', 'kapat', 'sil', 'kes'].includes(k)) { if (arm !== k + pid) { arm = k + pid; b.textContent = 'Emin misin? Tekrar bas'; return; } }
    arm = '';
    if (['giris', 'kayit', 'unuttum'].includes(k)) { view = k; err = info = ''; askRole = false; tab = 'hesap'; prep(); render(); window.scrollTo(0, 0); return; }
    if (k === 'atla') { tab = S.coach.on ? 'antrenor' : cur() ? 'plan' : 'profil'; render(); window.scrollTo(0, 0); return; }
    if (k === 'red') { delete M.pend[pid]; keep(); render(); return; }
    if (k === 'kabul' && !syncOn()) { if (!u) view = 'kayit'; tab = 'hesap'; prep(); render(); window.scrollTo(0, 0); return; }
    run(async () => {
      await load();
      if (k === 'google') chk(await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } }));
      if (k === 'tekrar') { chk(await c.auth.resend({ type: 'signup', email: mail, options: { emailRedirectTo: back() } })); info = 'Yeniden gönderdik.'; }
      if (k === 'onay') { M.h = chk(await c.from('hesap').update({ onay_at: new Date().toISOString() }).eq('id', u.id).select('rol,ad,telefon,onay_at').single()); M.skip = []; M.b = {}; keep(); await sync(); }
      if (k === 'tasi') { M.skip = []; keep(); await sync(); }
      if (k === 'esitle') await sync();
      if (k === 'kabul') {
        await sync(); // antrenör ilk kaydı hemen görsün
        if (chk(await c.rpc('davet_kabul', { p_kod: M.pend[pid], p_pid: pid }))) { delete M.pend[pid]; M.dv.push({ pid, ben: 'o', ok: true }); keep(); toast('Antrenörün artık antrenmanlarını görüyor.'); if (tab !== 'hesap') render(); }
        else toast('Antrenörünün daveti bulunamadı. Uygulamasını açıp internete bağlanmasını iste, sonra tekrar dene.', true);
      }
      if (k === 'kes') { chk(await c.from('davet').delete().eq('pid', pid).eq('ogrenci', u.id)); M.dv = M.dv.filter(x => x.pid !== pid || x.ben !== 'o'); keep(); info = 'Paylaşım kapandı.'; }
      if (k === 'cik') { await sync(); await c.auth.signOut({ scope: 'local' }); u = null; view = 'giris'; info = 'Çıkış yaptın. Kayıtların bu cihazda duruyor.'; }
      if (k === 'ciksil') {
        if (syncOn()) await sync();
        if (!syncOn() || online || pendingLocal()) { err = 'Kayıtların hesabına tam aktarılmadı, bu yüzden silinmedi. Önce eşitlemeyi aç veya internetini kontrol et.'; return; }
        await c.auth.signOut({ scope: 'local' }); u = null; removeLocal(); forget(); toast('Çıkış yaptın, kayıtlar bu cihazdan silindi.'); setTimeout(() => { tab = 'profil'; askRole = true; render(); }, 0);
      }
      if (k === 'kapat') { M.h.onay_at = null; clearTimeout(timer); chk(await c.from('hesap').update({ onay_at: null }).eq('id', u.id)); chk(await c.from('davet').delete().or(`antrenor.eq.${u.id},ogrenci.eq.${u.id}`)); chk(await c.from('kayit').delete().eq('user_id', u.id)); M.b = {}; M.dv = []; M.rp = {}; keep(); info = 'Eşitleme kapandı, buluttaki kayıtların silindi.'; }
      if (k === 'sil') { chk(await c.rpc('hesabimi_sil')); await c.auth.signOut({ scope: 'local' }).catch(() => {}); forget(); info = 'Hesabın ve buluttaki kayıtların silindi. Bu cihazdaki kayıtlar duruyor.'; }
    });
  }
  // Google düğmesi yalnızca sunucuda açıksa görünür
  let prepped = false;
  function prep() { if (prepped) return; prepped = true; load().catch(() => {}); fetch(CFG.url + '/auth/v1/settings', { headers: { apikey: CFG.key } }).then(r => r.json()).then(s => { google = !!s.external?.google; if (google && tab === 'hesap' && !u && !typing()) render(); }).catch(() => { prepped = false; }); }
  function start() {
    if (!CFG) return;
    const q = new URLSearchParams(location.hash.slice(1));
    if (q.get('error_code') || q.get('error')) { err = HATA[q.get('error_code')] || 'Giriş tamamlanamadı. Tekrar dene.'; tab = 'hesap'; askRole = false; history.replaceState(null, '', location.pathname + location.search); render(); }
    if (q.get('access_token')) { tab = 'hesap'; askRole = false; render(); }
    if (hasSession() || q.get('access_token')) load().catch(() => { online = 'bekliyor'; });
    addEventListener('online', () => u ? sync() : hasSession() && load().catch(() => {}));
    D.addEventListener('visibilitychange', () => { if (D.visibilityState === 'hidden') { if (timer) sync(); } else if (Date.now() - M.son > 3e4) sync(); });
    setInterval(() => { if (D.visibilityState === 'visible' && navigator.onLine) sync(); }, 12e4);
  }
  return {
    acik: !!CFG, html, submit, click, start, dirty, prep,
    get on() { return syncOn(); }, get user() { return u; },
    // program linkine eklenecek davet kodu
    kod(p) { if (!syncOn() || p.k || M.skip.includes(p.id)) return undefined; if (!p.c.inv) { p.c.inv = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_'); save(); } sync(); return p.c.inv; },
    davet(kod, pid) { if (CFG && /^[\w-]{20,40}$/.test(kod || '') && !M.dv.some(x => x.pid === pid && x.ben === 'o')) { M.pend[pid] = kod; keep(); } },
    kart: () => CFG ? pendCards() : '',
    bagli: pid => M.dv.some(x => x.pid === pid && x.ben === 'a' && x.ok),
    tanit: () => !CFG || u || hasSession() ? '' : `<div class="card"><h3>Kayıtların yalnızca bu cihazda</h3><p>Hesap açarsan telefon değişse de kaybolmaz, her cihazında aynı olur.</p><div class="row"><button class="primary" data-hs="kayit">Hesap aç</button><button data-hs="giris">Giriş yap</button></div></div>`
  };
})();
