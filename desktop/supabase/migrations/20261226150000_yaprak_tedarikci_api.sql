-- Tedarikçinin kendi sisteminden değer göndermesi. Malzeme listesi ve gelen veri, API anahtarından
-- çıkan anahtarla şifrelidir; API anahtarının kendisi burada durmaz.
create table yaprak.api_anahtarlari (
  kimlik text primary key check (kimlik ~ '^[A-Za-z0-9_-]{43}$'),
  kutu text not null references yaprak.form_kutulari on delete cascade,
  icerik text not null,
  olusturma timestamptz not null default now(), bitis timestamptz not null, son_kullanim timestamptz
);
create table yaprak.api_gonderimleri (
  id uuid primary key default gen_random_uuid(),
  anahtar text not null references yaprak.api_anahtarlari on delete cascade,
  ozet text not null, icerik text, geldi timestamptz not null
);
create index on yaprak.api_anahtarlari (kutu);
create index on yaprak.api_gonderimleri (anahtar, geldi desc);

alter table yaprak.api_anahtarlari enable row level security;
alter table yaprak.api_gonderimleri enable row level security;
revoke all on yaprak.api_anahtarlari, yaprak.api_gonderimleri from public;

comment on table yaprak.api_gonderimleri is 'Tedarikçi sistemlerinden gelen değerler, şifreli. Program alınca içerik silinir.';
