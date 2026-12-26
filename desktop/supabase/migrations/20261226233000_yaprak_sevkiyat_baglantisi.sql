-- Sevkiyatı hangi sistem bağlantısının getirdiği. Bağlantı yalnızca kendi getirdiği sevkiyatları günceller.
alter table public.sevkiyatlar add baglanti_id text;
create or replace view yaprak.sevkiyatlar with (security_invoker = true) as select * from public.sevkiyatlar;
comment on column public.sevkiyatlar.baglanti_id is 'Sevkiyatı getiren sistem bağlantısı. Boşsa elle ya da Excel ile girilmiştir';
