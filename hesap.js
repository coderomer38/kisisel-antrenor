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
  // Hesap ekranları yeniden çizilirken formda yazılanlar korunur
  const acc = () => !inc && ['hesap', 'giris', 'hesapbilgi', 'cikis'].includes(yer());
  let drawn = '';
  const draw = () => {
    if (!acc()) return;
    const f = el('#hsf'), old = f && drawn === yer() + view ? [...f.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value]) : [];
    render(); drawn = yer() + view;
    const n = el('#hsf'); if (n) old.forEach(([k, v]) => { const e = n.elements[k]; if (e) typeof v === 'boolean' ? e.checked = v : e.value = v; });
  };
  const ac = v => { view = v; if (yer() !== 'giris') go('giris'); else { render(); window.scrollTo(0, 0); } drawn = 'giris' + v; };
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
          if (ev === 'PASSWORD_RECOVERY') { view = 'yeni'; err = ''; setKapi(false); stack = [{ v: 'giris' }]; render(); }
          if (ses?.user) enter(ses.user);
          else if (ev === 'SIGNED_OUT' && u) { u = null; view = 'giris'; if (!draft && !inc) render(); }
        }, 0));
        ok(c);
      };
      s.onerror = () => { loading = null; s.remove(); no(new Error('fetch')); };
      D.head.append(s);
    });
  }

  let entering = '', fresh = false;
  async function enter(user) {
    if (u?.id === user.id || entering === user.id) { if (view === 'yeni') draw(); return; }
    entering = user.id; const giriste = fresh || yer() === 'giris' || needRole(); fresh = false;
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
      if (view !== 'yeni') view = 'hesap';
      // giriş ekranından gelindiyse hesabın türü görünümü belirler
      if (giriste && view !== 'yeni') {
        S.coach.on = h.rol === 'a'; S.role = 'o'; setKapi(false); save(); stack = []; tab = h.onay_at ? home() : 'hesap'; render(); window.scrollTo(0, 0);
        toast(h.rol === 'a' ? 'Antrenör hesabınla giriş yaptın.' : 'Öğrenci hesabınla giriş yaptın.');
      } else if (!typing() || acc()) draw();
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
      if (!typing() && !draft && !inc) { if (changed) { if (!stack.length) week = autoWeek(cur()); render(); } else draw(); }
    }
  }
  // eşitleme dışı kayıt: yeniden eşitleme başlatmadan yazar
  let quiet = false;
  const store = () => { quiet = true; try { save(); } finally { quiet = false; } };
  function dirty() { if (quiet || !syncOn()) return; clearTimeout(timer); timer = setTimeout(sync, 4000); }

  /* --- Ekranlar --- */
  const btn = (k, t, cls = '') => `<button type="button" data-hs="${k}" class="${cls}" ${busy ? 'disabled' : ''}>${t}</button>`;
  const tehlike = (k, t) => btn(k, arm === k ? 'Emin misin? Tekrar bas' : t, 'bad');
  const notes = () => (err ? `<p class="note bad" role="alert">${esc(err)}</p>` : '') + (info ? `<p class="note" role="status">${esc(info)}</p>` : '');
  const mailF = () => field('E-posta', 'mail', mail, 'email', 'required autocomplete="email" maxlength="120" autocapitalize="none"');
  const pass = (l, a) => field(l, 'sifre', '', 'password', `required autocomplete="${a}" maxlength="72" ${a === 'new-password' ? 'minlength="8"' : ''}`);
  const gBtn = () => google ? `<div class="row" style="margin-bottom:14px">${btn('google', 'Google ile devam et')}</div>` : '';
  const ana = t => `<button class="primary" ${busy ? 'disabled' : ''}>${busy ? 'Bekle…' : t}</button>`;
  const skipBtn = () => u ? '' : btn('atla', 'Hesapsız devam et', 'lnk');
  const RIZA = 'Profil, antrenman, kilo, ağrı ve hassas bölge kayıtların Almanya\'daki sunucumuzda (Supabase) hesabında saklanır. Sağlık taraması ve hamilelik yanıtların gönderilmez, yalnızca bu cihazda kalır.';
  const baslik = () => ({ yeni: 'Yeni şifre', posta: 'E-postanı kontrol et', unuttum: 'Şifreni sıfırla', kayit: S.coach.on ? 'Antrenör hesabı aç' : 'Öğrenci hesabı aç' })[view] || 'Giriş yap';
  function giris() {
    if (view === 'yeni') return `<form id="hsf">${notes()}<div class="card">${pass('Yeni şifre (en az 8 karakter)', 'new-password')}</div><div class="row">${ana('Şifreyi kaydet')}</div></form>`;
    if (view === 'posta') return `${notes()}<div class="card"><p><b>${esc(mail)}</b> adresine bir onay linki gönderdik. Linke dokununca hesabın açılır.</p><p class="mut">Gelmediyse istenmeyen klasörüne de bak.</p></div><div class="row">${btn('tekrar', 'Tekrar gönder')}${btn('giris', 'Giriş yap', 'primary')}</div>${skipBtn()}`;
    if (view === 'unuttum') return `<form id="hsf">${notes()}<p>E-postana yeni şifre belirlemen için bir link göndeririz.</p><div class="card">${mailF()}</div><div class="row">${btn('giris', 'Vazgeç')}${ana('Link gönder')}</div></form>`;
    const k = view === 'kayit';
    return `${pendNote()}<div class="seg" role="group">${btn('kayit', 'Hesap aç', k ? 'on' : '')}${btn('giris', 'Giriş yap', k ? '' : 'on')}</div>${k ? `<p class="mut">${S.coach.on ? 'Öğrencilerin ve ödemelerin her cihazında aynı olur.' : 'Programın ve antrenmanların her cihazında aynı olur.'}</p>` : ''}
      <form id="hsf">${notes()}${gBtn()}<div class="card"><div class="grid" style="grid-template-columns:1fr">${k ? field('Ad soyad', 'ad', '', 'text', 'required maxlength="60" autocomplete="name"') : ''}${mailF()}${pass(k ? 'Şifre (en az 8 karakter)' : 'Şifre', k ? 'new-password' : 'current-password')}${k ? field('Telefon (isteğe bağlı)', 'tel', '', 'tel', 'autocomplete="tel" placeholder="05xx xxx xx xx"') : ''}</div></div>
      ${k ? '<label class="q"><input type="checkbox" name="yas" required><span>18 yaşından büyüğüm veya velimin izni var.</span></label><p class="mut">Bilgilerinin nasıl kullanıldığı <a href="gizlilik" target="_blank" rel="noopener">gizlilik politikasında</a> yazar.</p>' : ''}
      <div class="row">${ana(k ? 'Hesap aç' : 'Giriş yap')}</div>${k ? '' : btn('unuttum', 'Şifremi unuttum', 'lnk')}</form>${skipBtn()}`;
  }
  const saat = t => { const d = new Date(t); return `${d.toDateString() === new Date().toDateString() ? 'bugün' : d.toLocaleDateString('tr-TR')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  // Hesabım ekranının üstü: kim giriş yaptı, eşitleme durumu ve çıkış
  function kimlik() {
    if (!CFG) return `<div class="card"><div class="who"><span class="av">${svg(IC.hesap)}</span><div><h2>${S.coach.on ? 'Antrenör' : 'Öğrenci'} görünümü</h2><span class="mut">Kayıtların yalnızca bu telefonda durur.</span></div></div><div class="row">${btn('kapi', 'Giriş ekranına dön')}</div></div>`;
    if (!u && hasSession() && M.h && !err) return '<div class="card"><p class="st off">Hesabın açılıyor</p></div>';
    if (!u) return `${notes()}<div class="card"><div class="who"><span class="av">${svg(IC.hesap)}</span><div><h2>Giriş yapmadın</h2><span class="mut">${S.coach.on ? 'Antrenör' : 'Öğrenci'} görünümündesin. Kayıtların yalnızca bu telefonda.</span></div></div><div class="row">${btn('giris', 'Giriş yap', 'primary')}${btn('kayit', 'Hesap aç')}</div>${btn('kapi', 'Giriş ekranına dön', 'lnk')}</div>${pendCards()}`;
    const n = M.skip.filter(id => S.profiles.some(p => p.id === id)).length, h = M.h;
    const durum = online === 'sürüyor' ? 'Eşitleniyor…' : online === 'bekliyor' ? 'İnternet gelince eşitlenecek. Kayıtların bu cihazda duruyor.' : online === 'hata' ? 'Eşitlenemedi, birazdan tekrar denenecek. Kayıtların bu cihazda duruyor.' : M.son ? `Eşitleme açık. Son: ${saat(M.son)}` : 'Eşitleme açık';
    return `${notes()}<div class="card"><div class="who"><span class="av">${initials(h.ad || u.email)}</span><div><h2>${esc(h.ad || 'Hesabım')}</h2><span class="mut">${esc(u.email || '')}</span></div></div><p><span class="badge">${h.rol === 'a' ? 'Antrenör' : 'Öğrenci'} hesabı</span></p>${h.onay_at ? `<p class="st ${online ? 'off' : ''}">${durum}</p>` : '<p class="st off">Kayıtların henüz hesabında değil</p>'}
      <div class="row">${h.onay_at ? btn('esitle', 'Şimdi eşitle') : ''}<button type="button" data-go="cikis" class="bad">Çıkış yap</button></div></div>
    ${!h.onay_at ? `<div class="card"><h3>Kayıtlarını hesabına taşı</h3><p>${RIZA}</p>${S.coach.on ? '<p>Öğrencilerinin bilgileri de hesabına taşınır. Taşımadan önce onlardan izin al.</p>' : ''}<p class="mut">Bu cihazdaki kopya silinmez. Onayını istediğin zaman geri alabilirsin.</p><div class="row">${btn('onay', 'Onaylıyorum, taşı', 'primary')}</div></div>`
      : n ? `<div class="card"><h3>Hesabında olmayan ${n} profil var</h3><p>Bu cihazdaki ${n} profil sana aitse hesabına ekleyebilirsin.</p><div class="row">${btn('tasi', 'Hesabıma ekle', 'primary')}</div></div>` : ''}
    ${pendCards()}${rows([rw('kalkan', 'Hesap bilgileri', 'Ad, telefon, paylaşım, hesabı silme', 'data-go="hesapbilgi"')])}`;
  }
  function bilgi() {
    if (!u) return '<div class="card"><p>Önce giriş yap.</p></div>';
    const h = M.h, bag = M.dv.filter(x => x.ben === 'o' && x.ok).map(x => S.profiles.find(p => p.id === x.pid)).filter(Boolean);
    return `${notes()}<form id="hsf" class="card"><div class="grid" style="grid-template-columns:1fr">${field('Ad soyad', 'ad', h.ad, 'text', 'required maxlength="60" autocomplete="name"')}${field('Telefon (isteğe bağlı)', 'tel', h.telefon ? '+' + h.telefon : '', 'tel', 'autocomplete="tel" placeholder="05xx xxx xx xx"')}</div><div class="row">${ana('Kaydet')}</div></form>
    ${bag.map(p => `<div class="card"><h3>Antrenörün ${esc(p.k?.n || '')} kayıtlarını görüyor</h3><p class="mut">Antrenmanların, kilon, ağrı işaretlerin ve değiştirdiğin hareketler. Kapatınca yenilerini göremez, daha önce gördükleri onda kalır.</p><div class="row"><button type="button" data-hs="kes" data-pid="${esc(p.id)}">${arm === 'kes' + p.id ? 'Emin misin? Tekrar bas' : 'Paylaşımı kapat'}</button></div></div>`).join('')}
    ${h.onay_at ? `<div class="card"><h3>Eşitlemeyi kapat</h3><p>Buluttaki kayıtların ve antrenör bağlantıların silinir, bu cihazdakiler kalır.</p><div class="row">${tehlike('kapat', 'Kapat ve buluttakileri sil')}</div></div>` : ''}
    <div class="card"><h3>Hesabı sil</h3><p>E-postan, telefonun ve buluttaki bütün kayıtların kalıcı olarak silinir. Bu cihazdaki kayıtlar kalır.</p><div class="row">${tehlike('sil', 'Hesabımı kalıcı olarak sil')}</div></div>`;
  }
  function cikis() {
    if (!u) return '<div class="card"><p>Zaten çıkış yaptın.</p></div>';
    return `${notes()}<div class="card"><h3>Bu telefon senin mi?</h3><p>Kayıtların telefonda kalır, tekrar girince kaldığın yerden devam edersin.</p><div class="row">${btn('cik', busy ? 'Bekle…' : 'Çıkış yap', 'primary')}</div></div>
    <div class="card"><h3>Telefon başkasının mı?</h3><p>Çıkış yaparken kayıtların bu telefondan da silinir. Hesabındakiler durur.</p><div class="row">${tehlike('ciksil', 'Çıkış yap ve kayıtları sil')}</div></div>`;
  }
  /* --- Antrenör ve öğrenci bağlantısı --- */
  const pendList = () => Object.keys(M.pend).map(id => S.profiles.find(p => p.id === id && p.k)).filter(Boolean);
  const pendNote = () => pendList().length ? '<p class="note">Antrenörünle paylaşmak için önce hesap aç veya giriş yap.</p>' : '';
  const pendCards = () => pendList().map(p => `<div class="card"><h3>${esc(p.k.n || 'Antrenörün')} antrenmanlarını canlı görsün mü?</h3><p>Yaptığın antrenmanları, kilonu, ağrı işaretlerini ve değiştirdiğin hareketleri görür. Rapor göndermen gerekmez, istediğin an kapatabilirsin.</p><div class="row">${syncOn() || !u ? `<button type="button" class="primary" data-hs="kabul" data-pid="${esc(p.id)}">Paylaş</button>` : (yer() === 'hesap' ? '<span class="mut">Önce yukarıdan kayıtlarını hesabına taşı.</span>' : '<button type="button" class="primary" data-tab="hesap">Önce kayıtlarını hesabına taşı</button>')}<button type="button" data-hs="red" data-pid="${esc(p.id)}">Şimdi değil</button></div></div>`).join('');

  const run = async f => { if (busy) return; busy = true; err = ''; info = ''; draw(); try { await f(); } catch (e) { err = hata(e); } finally { busy = false; draw(); } };
  const chk = r => { if (r.error) throw r.error; return r.data; };
  const back = () => location.origin + location.pathname;
  function forget() { M = bos(); keep(); u = null; view = 'giris'; online = ''; clearTimeout(timer); }
  function removeLocal() {
    const ids = new Set(Object.keys(M.b)); S.profiles = S.profiles.filter(p => !ids.has(p.id)); S.cur = S.profiles[0]?.id || null;
    S.coach = cleanCoach(); S.role = ''; LV = null; lvSave(); try { localStorage.removeItem(LOGKEY); } catch (_) {} dropBackup(); store();
  }
  // çıkıştan sonra giriş ekranı açılır
  function cikti(t) { u = null; view = 'giris'; setKapi(true); stack = []; tab = home(); render(); window.scrollTo(0, 0); toast(t); }
  const pendingLocal = () => S.profiles.some(p => !M.skip.includes(p.id) && M.b[p.id]?.h !== hOf(pack(p)));

  function submit(form, f) {
    if (form.id !== 'hsf') return false;
    const m = String(f.get('mail') || '').trim().toLowerCase(), pw = f.get('sifre'); if (m) mail = m;
    run(async () => {
      await load();
      if (view === 'yeni') { chk(await c.auth.updateUser({ password: pw })); view = 'hesap'; S.role = S.role || 'o'; stack = []; tab = 'hesap'; info = 'Şifren değişti.'; }
      else if (u) { const t = String(f.get('tel') || ''), tel = phone(t); if (t.trim() && !tel) { err = 'Telefon numarasını kontrol et.'; return; } M.h = chk(await c.from('hesap').update({ ad: f.get('ad').trim(), telefon: tel }).eq('id', u.id).select('rol,ad,telefon,onay_at').single()); keep(); info = 'Bilgilerin kaydedildi.'; }
      else if (view === 'unuttum') { chk(await c.auth.resetPasswordForEmail(m, { redirectTo: back() })); info = 'Bu e-postayla bir hesap varsa sıfırlama linki birkaç dakika içinde gelir.'; }
      else if (view === 'kayit') {
        const t = String(f.get('tel') || ''), tel = phone(t); if (t.trim() && !tel) { err = 'Telefon numarasını kontrol et veya boş bırak.'; return; }
        const r = chk(await c.auth.signUp({ email: m, password: pw, options: { emailRedirectTo: back(), data: { rol: S.coach.on ? 'a' : 'o', ad: f.get('ad').trim(), telefon: tel } } }));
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
    if (['giris', 'kayit', 'unuttum'].includes(k)) { err = info = ''; prep(); ac(k); return; }
    if (k === 'kapi') { setKapi(true); err = info = ''; stack = []; tab = home(); render(); window.scrollTo(0, 0); return; }
    if (k === 'atla') { setKapi(false); S.role = 'o'; save(); stack = []; tab = home(); render(); window.scrollTo(0, 0); return; }
    if (k === 'red') { delete M.pend[pid]; keep(); render(); return; }
    if (k === 'kabul' && !syncOn()) { prep(); if (u) setTab('hesap'); else ac('kayit'); return; }
    run(async () => {
      await load();
      if (k === 'google') chk(await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } }));
      if (k === 'tekrar') { chk(await c.auth.resend({ type: 'signup', email: mail, options: { emailRedirectTo: back() } })); info = 'Yeniden gönderdik.'; }
      if (k === 'onay') { M.h = chk(await c.from('hesap').update({ onay_at: new Date().toISOString() }).eq('id', u.id).select('rol,ad,telefon,onay_at').single()); M.skip = []; M.b = {}; keep(); await sync(); }
      if (k === 'tasi') { M.skip = []; keep(); await sync(); }
      if (k === 'esitle') await sync();
      if (k === 'kabul') {
        await sync(); // antrenör ilk kaydı hemen görsün
        if (chk(await c.rpc('davet_kabul', { p_kod: M.pend[pid], p_pid: pid }))) { delete M.pend[pid]; M.dv.push({ pid, ben: 'o', ok: true }); keep(); toast('Antrenörün artık antrenmanlarını görüyor.'); if (!acc()) render(); }
        else toast('Antrenörünün daveti bulunamadı. Uygulamasını açıp internete bağlanmasını iste, sonra tekrar dene.', true);
      }
      if (k === 'kes') { chk(await c.from('davet').delete().eq('pid', pid).eq('ogrenci', u.id)); M.dv = M.dv.filter(x => x.pid !== pid || x.ben !== 'o'); keep(); info = 'Paylaşım kapandı.'; }
      if (k === 'cik') { await sync(); await c.auth.signOut({ scope: 'local' }); cikti('Çıkış yaptın.'); }
      if (k === 'ciksil') {
        if (syncOn()) await sync();
        if (!syncOn() || online || pendingLocal()) { err = 'Kayıtların hesabına tam aktarılmadı, bu yüzden silinmedi. Önce eşitlemeyi aç veya internetini kontrol et.'; return; }
        await c.auth.signOut({ scope: 'local' }); u = null; removeLocal(); forget(); cikti('Çıkış yaptın, kayıtlar bu cihazdan silindi.');
      }
      if (k === 'kapat') { M.h.onay_at = null; clearTimeout(timer); chk(await c.from('hesap').update({ onay_at: null }).eq('id', u.id)); chk(await c.from('davet').delete().or(`antrenor.eq.${u.id},ogrenci.eq.${u.id}`)); chk(await c.from('kayit').delete().eq('user_id', u.id)); M.b = {}; M.dv = []; M.rp = {}; keep(); info = 'Eşitleme kapandı, buluttaki kayıtların silindi.'; }
      if (k === 'sil') { chk(await c.rpc('hesabimi_sil')); await c.auth.signOut({ scope: 'local' }).catch(() => {}); forget(); cikti('Hesabın ve buluttaki kayıtların silindi.'); }
    });
  }
  // Google düğmesi yalnızca sunucuda açıksa görünür
  let prepped = false;
  function prep() { if (prepped) return; prepped = true; load().catch(() => {}); fetch(CFG.url + '/auth/v1/settings', { headers: { apikey: CFG.key } }).then(r => r.json()).then(s => { google = !!s.external?.google; if (google && !u && !typing()) draw(); }).catch(() => { prepped = false; }); }
  function start() {
    if (!CFG) return;
    const q = new URLSearchParams(location.hash.slice(1));
    if (q.get('error_code') || q.get('error')) { err = HATA[q.get('error_code')] || 'Giriş tamamlanamadı. Tekrar dene.'; stack = [{ v: 'giris' }]; history.replaceState(history.state, '', location.pathname + location.search); render(); }
    if (q.get('access_token')) { fresh = true; stack = [{ v: 'giris' }]; render(); }
    if (hasSession() || q.get('access_token')) load().catch(() => { online = 'bekliyor'; });
    addEventListener('online', () => u ? sync() : hasSession() && load().catch(() => {}));
    D.addEventListener('visibilitychange', () => { if (D.visibilityState === 'hidden') { if (timer) sync(); } else if (Date.now() - M.son > 3e4) sync(); });
    setInterval(() => { if (D.visibilityState === 'visible' && navigator.onLine) sync(); }, 12e4);
  }
  return {
    acik: !!CFG, giris, baslik, kimlik, bilgi, cikis, submit, click, start, dirty, prep,
    get tanidik() { return !!M.uid; },
    // görünüm değişince hesabın türü de değişir
    rol() { const r = S.coach.on ? 'a' : 'o'; if (!u || !M.h || M.h.rol === r) return; M.h.rol = r; keep(); c.from('hesap').update({ rol: r }).eq('id', u.id).then(() => {}, () => {}); },
    get on() { return syncOn(); }, get user() { return u; },
    // program linkine eklenecek davet kodu
    kod(p) { if (!syncOn() || p.k || M.skip.includes(p.id)) return undefined; if (!p.c.inv) { p.c.inv = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_'); save(); } sync(); return p.c.inv; },
    davet(kod, pid) { if (CFG && /^[\w-]{20,40}$/.test(kod || '') && !M.dv.some(x => x.pid === pid && x.ben === 'o')) { M.pend[pid] = kod; keep(); } },
    kart: () => CFG ? pendCards() : '',
    bagli: pid => M.dv.some(x => x.pid === pid && x.ben === 'a' && x.ok),
    tanit: () => !CFG || u || hasSession() ? '' : `<div class="card"><h3>Kayıtların yalnızca bu cihazda</h3><p>Hesap açarsan telefon değişse de kaybolmaz, her cihazında aynı olur.</p><div class="row"><button data-hs="kayit">Hesap aç</button><button data-hs="giris">Giriş yap</button></div></div>`
  };
})();
