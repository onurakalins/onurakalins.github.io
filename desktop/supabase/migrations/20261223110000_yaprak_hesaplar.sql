-- Yaprak kullanıcı hesapları. Tablolara yalnızca yaprak-hesap işlevi erişir;
-- şema Data API'ye açılmaz, anon ve authenticated rollerinin hiçbir yetkisi yoktur.
create schema if not exists yaprak;
revoke all on schema yaprak from public;

create table yaprak.ayar (
  id smallint primary key default 1 check (id = 1),
  kurtarma_ozet text, kurtarma_yanlis int not null default 0, kurtarma_kilit timestamptz,
  iki_adim boolean not null default false,
  posta jsonb, posta_sifre_id uuid,
  kurulum_ozet text, kurulum_bitis timestamptz
);
insert into yaprak.ayar default values;

create table yaprak.hesaplar (
  kullanici_adi text primary key check (kullanici_adi ~ '^[a-z0-9._-]{3,32}$'),
  ad text not null, yetki text not null check (yetki in ('yonetici', 'kullanici')), etkin boolean not null default true,
  eposta text unique, eposta_dogrulandi boolean not null default false,
  sifre_ozet text not null, gecici_sifre boolean not null default false,
  yanlis int not null default 0, kilit timestamptz,
  olusturma timestamptz not null default now(), son_giris timestamptz
);
create table yaprak.oturumlar (
  ozet text primary key,
  kullanici text references yaprak.hesaplar on delete cascade,
  bekleyen text references yaprak.hesaplar on delete cascade,
  bitis timestamptz not null
);
create index on yaprak.oturumlar (kullanici);
create index on yaprak.oturumlar (bekleyen);
create table yaprak.kodlar (anahtar text primary key, kod text not null, adres text not null, zaman timestamptz not null, yanlis int not null default 0);
create table yaprak.gonderimler (kullanici text not null, zaman timestamptz not null);
create index on yaprak.gonderimler (kullanici);

alter table yaprak.ayar enable row level security;
alter table yaprak.hesaplar enable row level security;
alter table yaprak.oturumlar enable row level security;
alter table yaprak.kodlar enable row level security;
alter table yaprak.gonderimler enable row level security;
revoke all on all tables in schema yaprak from public;

comment on schema yaprak is 'Yaprak karbon programının kullanıcı hesapları';
comment on table yaprak.hesaplar is 'Programa giriş hesapları. Şifreler geri çevrilemeyen özettir.';

-- Hesapların ilk taşınması için 24 saat geçerli tek kullanımlık kod. SQL Editor: select yaprak.kurulum_kodu();
create function yaprak.kurulum_kodu() returns text language plpgsql security invoker set search_path = '' as $$
declare k text := upper(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 14, 24));
begin
  if exists (select 1 from yaprak.hesaplar) then raise exception 'Bu projede Yaprak hesapları zaten var.'; end if;
  update yaprak.ayar set kurulum_ozet = encode(sha256(convert_to(k, 'UTF8')), 'hex'), kurulum_bitis = now() + interval '24 hours' where id = 1;
  return regexp_replace(k, '(.{4})(?!$)', '\1-', 'g');
end $$;
revoke all on function yaprak.kurulum_kodu() from public;
