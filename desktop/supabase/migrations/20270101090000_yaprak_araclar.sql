-- Plakalı araçlar ve aylık yakıtları. Sütunların karşılığı src/engine/veritabani.ts dosyasındadır.
-- 0.33 ve önceki sürümler bu tabloları ve sütunları tanımaz, dokunmaz.
create table public.araclar (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, plaka text not null, sahiplik text not null check (sahiplik in ('Öz mal','Kiralık','Nakliyeci')), yakiti_alan text check (yakiti_alan in ('Biz','Nakliyeci')),
  baslangic date, bitis date, arac_tipi_id text, tesis_id text, nakliyeci_id text, onceki_donemler jsonb,
  primary key (sirket_id, id)
);
create table public.arac_yakitlari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, donem text not null, yil int, ay int, plaka text not null, arac_id text, tesis_id text, sahiplik text, yakit_id text, miktar numeric check (miktar >= 0), birim text, km numeric check (km >= 0),
  kapsam int, kg_co2e numeric, toplama_giren_kg_co2e numeric, veri_kaynagi text check (veri_kaynagi in ('Elle','Excel','Sistem')),
  primary key (sirket_id, id)
);
alter table public.sevkiyat_ayaklari add plaka text, add sefer_no text, add sahiplik text;

do $$
declare x text[];
begin
  foreach x slice 1 in array array[['araclar','arac_tipi_id','arac_tipleri'], ['araclar','tesis_id','tesisler'], ['araclar','nakliyeci_id','nakliyeciler'], ['arac_yakitlari','arac_id','araclar'], ['arac_yakitlari','tesis_id','tesisler'], ['arac_yakitlari','yakit_id','emisyon_faktorleri']] loop
    execute format('alter table public.%1$I add constraint %4$I foreign key (sirket_id, %2$I) references public.%3$I (sirket_id, id) deferrable initially deferred', x[1], x[2], x[3], x[1] || '_' || x[2] || '_fkey');
    execute format('create index on public.%I (sirket_id, %I)', x[1], x[2]);
  end loop;
end $$;

create or replace function yaprak.veri_tablolari() returns text[] language sql immutable set search_path = '' as $$
  select array['sirketler','tesisler','tedarikciler','faktor_paketleri','emisyon_faktorleri','malzemeler','sayaclar','ekipmanlar','urunler','urun_uretimleri','urun_receteleri','faaliyetler','sayac_okumalari','enerji_akislari','akis_adimlari','akis_baglantilari','urun_ayak_izleri',
    'arac_tipleri','nakliyeciler','guzergahlar','araclar','arac_yakitlari','sevkiyatlar','sevkiyat_ayaklari','cbam_ayarlari','cbam_mallari','cbam_onculleri','gri_aciklamalari','baglantilar','sutun_eslemeleri','veri_aktarimlari']
$$;

-- Hazır özetlere araç yakıtı da girer. Nakliyeciye verilen yakıt sevkiyatların içinde sayıldığı için yalnızca sefere bağlanamayan kısmı eklenir.
create or replace view public.aylik_emisyonlar with (security_invoker = true) as
  select f.sirket_id, f.donem, f.yil, f.ay, t.ad as tesis, f.kapsam, round(sum(f.kg_co2e) / 1000, 2) as ton_co2e
  from (select sirket_id, donem, yil, ay, tesis_id, kapsam, kg_co2e from public.faaliyetler
    union all select sirket_id, donem, yil, ay, tesis_id, kapsam, toplama_giren_kg_co2e from public.arac_yakitlari where toplama_giren_kg_co2e > 0
    union all select a.sirket_id, v.donem, v.yil, v.ay, v.tesis_id, a.kapsam, a.kg_co2e from public.sevkiyat_ayaklari a join public.sevkiyatlar v on v.sirket_id = a.sirket_id and v.id = a.sevkiyat_id where a.toplama_girer) f
  left join public.tesisler t on t.sirket_id = f.sirket_id and t.id = f.tesis_id group by f.sirket_id, f.donem, f.yil, f.ay, t.ad, f.kapsam;
create or replace view public.yillik_emisyonlar with (security_invoker = true) as
  select s.sirket_id, s.ad as sirket, f.yil, round(sum(f.kg_co2e) filter (where f.kapsam = 1) / 1000, 2) as kapsam1_ton, round(sum(f.kg_co2e) filter (where f.kapsam = 2) / 1000, 2) as kapsam2_ton,
    round(sum(f.kg_co2e) filter (where f.kapsam = 3) / 1000, 2) as kapsam3_ton, round(sum(f.kg_co2e) / 1000, 2) as toplam_ton
  from (select sirket_id, yil, kapsam, kg_co2e from public.faaliyetler
    union all select sirket_id, yil, kapsam, toplama_giren_kg_co2e from public.arac_yakitlari where toplama_giren_kg_co2e > 0
    union all select a.sirket_id, v.yil, a.kapsam, a.kg_co2e from public.sevkiyat_ayaklari a join public.sevkiyatlar v on v.sirket_id = a.sirket_id and v.id = a.sevkiyat_id where a.toplama_girer) f
  join public.sirketler s on s.sirket_id = f.sirket_id group by s.sirket_id, s.ad, f.yil;

create or replace view yaprak.sevkiyat_ayaklari with (security_invoker = true) as select * from public.sevkiyat_ayaklari;
do $$
declare t text; r text; n text;
begin
  foreach t in array array['araclar','arac_yakitlari'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create view yaprak.%1$I with (security_invoker = true) as select * from public.%1$I', t);
    execute format('comment on view yaprak.%1$I is %2$L', t, 'public.' || t || ' tablosunun görünümü');
    foreach n in array array['public', 'yaprak'] loop
      execute format('revoke all on %I.%I from public', n, t);
      foreach r in array array['anon', 'authenticated'] loop
        if exists (select 1 from pg_catalog.pg_roles where rolname = r) then execute format('revoke all on %I.%I from %I', n, t, r); end if;
      end loop;
    end loop;
  end loop;
end $$;

comment on table public.araclar is 'Plakalı araçlar. Sahiplik kapsamı belirler: öz mal ve kiralık Kapsam 1, nakliyeci Kapsam 3';
comment on column public.araclar.onceki_donemler is 'Sahipliği değişen aracın eski dönemleri. Geçmiş ayların hesabı bunlarla aynı kalır';
comment on table public.arac_yakitlari is 'Plakaların aylık yakıtı';
comment on column public.sevkiyat_ayaklari.plaka is 'Aracın plakası. Araçlar tablosunda varsa sahiplik oradan gelir';
comment on column public.sevkiyat_ayaklari.toplama_girer is 'Kendi aracınızda false: yakıtı Kapsam 1 yakıt kaydında sayılır, burada yalnızca bilgi olarak durur';
do $$
declare x text[];
begin
  foreach x slice 1 in array array[['arac_yakitlari','yil'], ['arac_yakitlari','ay'], ['arac_yakitlari','arac_id'], ['arac_yakitlari','tesis_id'], ['arac_yakitlari','sahiplik'], ['arac_yakitlari','birim'], ['arac_yakitlari','kapsam'], ['arac_yakitlari','kg_co2e'], ['arac_yakitlari','toplama_giren_kg_co2e'], ['sevkiyat_ayaklari','sahiplik']]
  loop execute format('comment on column public.%I.%I is %L', x[1], x[2], 'Program hesaplar. Elle değiştirilen değer sonraki yenilemede düzelir'); end loop;
end $$;
