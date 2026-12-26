-- Haritada elle düzeltilen çıkış ve varış konumları. Boşsa program yer adından bulur.
alter table public.guzergahlar add nereden_boylam numeric check (nereden_boylam between -180 and 180), add nereden_enlem numeric check (nereden_enlem between -90 and 90), add nereye_boylam numeric check (nereye_boylam between -180 and 180), add nereye_enlem numeric check (nereye_enlem between -90 and 90);
create or replace view yaprak.guzergahlar with (security_invoker = true) as select * from public.guzergahlar;
comment on column public.guzergahlar.nereden_boylam is 'Çıkışın haritada elle seçilen boylamı. Boşsa konum yer adından bulunur';
comment on column public.guzergahlar.nereye_boylam is 'Varışın haritada elle seçilen boylamı. Boşsa konum yer adından bulunur';
