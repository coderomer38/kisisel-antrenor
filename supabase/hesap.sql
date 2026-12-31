create table public.hesap (
  id uuid primary key references auth.users(id) on delete cascade,
  rol text not null check (rol in ('a','o')),
  ad text not null default '' check (length(ad) <= 60),
  telefon text not null default '' check (telefon ~ '^[0-9]{0,15}$'),
  onay_at timestamptz,
  created_at timestamptz not null default now()
);

-- Her profil bir satır. pid '_ayar' ise uygulama ayarları ve marka.
create table public.kayit (
  user_id uuid not null default auth.uid() references public.hesap(id) on delete cascade,
  pid text not null check (pid ~ '^[A-Za-z0-9_-]{1,60}$'),
  data jsonb,
  silindi boolean not null default false,
  surum integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, pid),
  check (silindi = (data is null)),
  check (data is null or (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000000)),
  -- sağlık taraması yanıtları sunucuya hiç yazılamaz
  check (data is null or not (data ?| array['screen','pregnant','cleared']))
);

-- Antrenörün öğrenciye daveti. ogrenci dolunca öğrenci kabul etmiştir.
create table public.davet (
  antrenor uuid not null default auth.uid() references public.hesap(id) on delete cascade,
  pid text not null check (pid ~ '^[A-Za-z0-9_-]{1,60}$'),
  kod text not null unique check (kod ~ '^[A-Za-z0-9_-]{20,40}$'),
  ogrenci uuid references public.hesap(id) on delete cascade,
  kabul_at timestamptz,
  primary key (antrenor, pid),
  check (ogrenci is null or ogrenci <> antrenor)
);
create index davet_ogrenci on public.davet (ogrenci);

create function public.kayit_kontrol() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.kayit k where k.user_id = new.user_id) >= 500 then
    raise exception 'kayit siniri';
  end if;
  return new;
end $$;
create trigger kayit_kontrol before insert or update on public.kayit
  for each row execute function public.kayit_kontrol();

alter table public.hesap enable row level security;
alter table public.kayit enable row level security;
alter table public.davet enable row level security;

revoke all on public.hesap, public.kayit, public.davet from anon, authenticated;
grant select, insert, update on public.hesap to authenticated;
grant select, insert, update, delete on public.kayit to authenticated;
grant select, delete on public.davet to authenticated;
grant insert (antrenor, pid, kod) on public.davet to authenticated;

create policy hesap_oku on public.hesap for select to authenticated using (id = (select auth.uid()));
create policy hesap_ekle on public.hesap for insert to authenticated with check (id = (select auth.uid()));
create policy hesap_degistir on public.hesap for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy kayit_oku on public.kayit for select to authenticated using (user_id = (select auth.uid()));
create policy kayit_sil on public.kayit for delete to authenticated using (user_id = (select auth.uid()));
create policy kayit_ekle on public.kayit for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (select 1 from public.hesap h where h.id = (select auth.uid()) and h.onay_at is not null));
create policy kayit_degistir on public.kayit for update to authenticated using (user_id = (select auth.uid())) with check (
  user_id = (select auth.uid()) and exists (select 1 from public.hesap h where h.id = (select auth.uid()) and h.onay_at is not null));

create policy davet_oku on public.davet for select to authenticated using ((select auth.uid()) in (antrenor, ogrenci));
create policy davet_sil on public.davet for delete to authenticated using ((select auth.uid()) in (antrenor, ogrenci));
create policy davet_ekle on public.davet for insert to authenticated with check (antrenor = (select auth.uid()));

-- Öğrenci daveti kabul eder. Kod tek kişiliktir.
create function public.davet_kabul(p_kod text, p_pid text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or not exists (select 1 from public.hesap h where h.id = u and h.onay_at is not null) then return false; end if;
  update public.davet d set ogrenci = u, kabul_at = now()
    where d.kod = p_kod and d.pid = p_pid and d.antrenor <> u and (d.ogrenci is null or d.ogrenci = u);
  return found;
end $$;

-- Antrenör yalnızca kabul eden öğrencinin antrenman, kilo, ağrı ve değiştirilen hareket kayıtlarını görür.
create function public.ogrenci_raporlari() returns table (pid text, data jsonb)
language sql stable security definer set search_path = '' as $$
  select d.pid, jsonb_build_object('logs', k.data->'logs', 'weights', k.data->'weights', 'pain', k.data->'pain', 'swap', k.data->'swap')
  from public.davet d join public.kayit k on k.user_id = d.ogrenci and k.pid = d.pid
  where d.antrenor = auth.uid() and not k.silindi
$$;

-- Kişi kendi hesabını siler, bağlı bütün satırlar da silinir.
create function public.hesabimi_sil() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.davet_kabul(text, text), public.ogrenci_raporlari(), public.hesabimi_sil(), public.kayit_kontrol() from public, anon, authenticated;
grant execute on function public.davet_kabul(text, text), public.ogrenci_raporlari(), public.hesabimi_sil() to authenticated;
