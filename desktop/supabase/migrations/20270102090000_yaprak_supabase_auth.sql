-- Hesaplar Supabase Auth'a geçer. Şifre, e-posta, oturum ve kapatma auth.users tablosundadır;
-- burada yalnızca Auth'ta olmayanlar durur: kullanıcı adı, yetki, geçici şifre ve deneme sayaçları.
create table yaprak.profiller (
  id uuid primary key references auth.users on delete cascade,
  kullanici_adi text not null unique check (kullanici_adi ~ '^[a-z0-9._-]{3,32}$'),
  ad text not null, yetki text not null check (yetki in ('yonetici', 'kullanici', 'izleyici')),
  eposta_dogrulandi boolean not null default false, gecici_sifre boolean not null default false,
  eski_ozet text,
  yanlis int not null default 0, kilit timestamptz,
  kod_yanlis int not null default 0, kod_adres text,
  bekleyen_ozet text, bekleyen_bitis timestamptz, kurtarma_oturumu uuid,
  olusturma timestamptz not null default now(), son_giris timestamptz
);
alter table yaprak.profiller enable row level security;
revoke all on yaprak.profiller from public;
comment on table yaprak.profiller is 'Supabase Auth kullanıcılarının Yaprak''taki adı ve yetkisi';
comment on column yaprak.profiller.eski_ozet is 'Supabase Auth''tan önceki şifre özeti. İlk doğru girişte şifre Auth''a yazılır ve bu alan boşalır.';
-- Kod sorma açılmadan önce başlamış oturumlar düşmesin
alter table yaprak.ayar add column iki_adim_zaman timestamptz;

create or replace function yaprak.kurulum_kodu() returns text language plpgsql security invoker set search_path = '' as $$
declare k text := upper(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 14, 24));
begin
  if exists (select 1 from yaprak.hesaplar) or exists (select 1 from yaprak.profiller) then raise exception 'Bu projede Yaprak hesapları zaten var.'; end if;
  update yaprak.ayar set kurulum_ozet = encode(sha256(convert_to(k, 'UTF8')), 'hex'), kurulum_bitis = now() + interval '24 hours' where id = 1;
  return regexp_replace(k, '(.{4})(?!$)', '\1-', 'g');
end $$;
