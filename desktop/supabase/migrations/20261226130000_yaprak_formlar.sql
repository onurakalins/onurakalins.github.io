-- Tedarikçi internet formu. Form ve cevap programda ve tarayıcıda şifrelenir; anahtar yalnızca
-- tedarikçiye giden bağlantıdadır, buraya hiç gelmez. Tablolara yalnızca yaprak-form işlevi erişir.
create table yaprak.form_kodu (id smallint primary key default 1 check (id = 1), ozet text not null, bitis timestamptz not null);
-- Programın kurulu olduğu her bilgisayar bir kutudur; anahtarının yalnızca özeti durur
create table yaprak.form_kutulari (ozet text primary key, olusturma timestamptz not null default now(), son_bakis timestamptz);
create table yaprak.formlar (
  kimlik text primary key check (kimlik ~ '^[A-Za-z0-9_-]{43}$'),
  kutu text not null references yaprak.form_kutulari on delete cascade,
  icerik text, yanit text,
  olusturma timestamptz not null default now(), bitis timestamptz not null,
  acildi timestamptz, yanitlandi timestamptz
);
create index on yaprak.formlar (kutu);
create index on yaprak.formlar (bitis);

alter table yaprak.form_kodu enable row level security;
alter table yaprak.form_kutulari enable row level security;
alter table yaprak.formlar enable row level security;
revoke all on yaprak.form_kodu, yaprak.form_kutulari, yaprak.formlar from public;

comment on table yaprak.formlar is 'Tedarikçiye gönderilen formlar ve cevapları, şifreli. Program cevabı alınca içerik silinir.';

-- Programı bağlamak için 24 saat geçerli tek kullanımlık kod. SQL Editor: select yaprak.form_kodu();
create function yaprak.form_kodu() returns text language plpgsql security invoker set search_path = '' as $$
declare k text := upper(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 14, 24));
begin
  insert into yaprak.form_kodu (ozet, bitis) values (encode(sha256(convert_to(k, 'UTF8')), 'hex'), now() + interval '24 hours')
    on conflict (id) do update set ozet = excluded.ozet, bitis = excluded.bitis;
  return regexp_replace(k, '(.{4})(?!$)', '\1-', 'g');
end $$;
revoke all on function yaprak.form_kodu() from public;
