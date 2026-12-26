-- Taşıma: araç tipleri, nakliyeciler, güzergâhlar ve sevkiyatlar. Sütunların karşılığı src/engine/veritabani.ts dosyasındadır.
-- 0.26 ve önceki sürümler bu tabloları tanımaz ve dokunmaz.
create table public.arac_tipleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, kod text, ad text, tasima_yolu text check (tasima_yolu in ('Kara yolu','Deniz yolu','Demir yolu','Hava yolu')),
  yakma_kg_co2e_tkm numeric check (yakma_kg_co2e_tkm >= 0), uretim_kg_co2e_tkm numeric check (uretim_kg_co2e_tkm >= 0), kaynak text, kutuphane boolean,
  primary key (sirket_id, id)
);
create table public.nakliyeciler (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, kod text, ad text, ulke text, iletisim text,
  primary key (sirket_id, id)
);
create table public.guzergahlar (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, kod text, nereden text, nereye text, tasima_yolu text check (tasima_yolu in ('Kara yolu','Deniz yolu','Demir yolu','Hava yolu')), mesafe_km numeric check (mesafe_km >= 0),
  primary key (sirket_id, id)
);
create table public.sevkiyatlar (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, sevkiyat_no text, tarih date not null, donem text, yil int, ay int, yon text not null check (yon in ('Gelen','Giden','Tesisler arası')), tesis_id text, tedarikci_id text, karsi_taraf text,
  malzeme_id text, urun_id text, agirlik_t numeric check (agirlik_t >= 0), navlunu_odeyen text check (navlunu_odeyen in ('Biz','Müşteri')), ton_km numeric, kg_co2e numeric, kg_co2e_uretim_dahil numeric, veri_kaynagi text check (veri_kaynagi in ('Elle','Excel','Sistem')), aciklama text,
  primary key (sirket_id, id)
);
create table public.sevkiyat_ayaklari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null default gen_random_uuid()::text, sira int, sevkiyat_id text not null, guzergah_id text, arac_tipi_id text, nakliyeci_id text, kendi_aracimiz boolean, gercek_mesafe_km numeric check (gercek_mesafe_km >= 0),
  yakit_id text, yakit_miktari numeric check (yakit_miktari >= 0), nakliyeci_kg_co2e numeric check (nakliyeci_kg_co2e >= 0), nakliyeci_uretim_dahil boolean, ton_km numeric, kapsam int, kapsam3_kategori int, dayanak text, toplama_girer boolean, kg_co2e numeric, kg_co2e_uretim_dahil numeric,
  primary key (sirket_id, id)
);

do $$
declare x text[];
begin
  foreach x slice 1 in array array[['sevkiyatlar','tesis_id','tesisler'], ['sevkiyatlar','tedarikci_id','tedarikciler'], ['sevkiyatlar','malzeme_id','malzemeler'], ['sevkiyatlar','urun_id','urunler'],
    ['sevkiyat_ayaklari','guzergah_id','guzergahlar'], ['sevkiyat_ayaklari','arac_tipi_id','arac_tipleri'], ['sevkiyat_ayaklari','nakliyeci_id','nakliyeciler'], ['sevkiyat_ayaklari','yakit_id','emisyon_faktorleri']] loop
    execute format('alter table public.%1$I add constraint %4$I foreign key (sirket_id, %2$I) references public.%3$I (sirket_id, id) deferrable initially deferred', x[1], x[2], x[3], x[1] || '_' || x[2] || '_fkey');
    execute format('create index on public.%I (sirket_id, %I)', x[1], x[2]);
  end loop;
end $$;
alter table public.sevkiyat_ayaklari add constraint sevkiyat_ayaklari_sevkiyat_id_fkey foreign key (sirket_id, sevkiyat_id) references public.sevkiyatlar (sirket_id, id) on delete cascade deferrable initially deferred;
create index on public.sevkiyat_ayaklari (sirket_id, sevkiyat_id);
create index on public.sevkiyatlar (sirket_id, tarih);

create or replace function yaprak.veri_tablolari() returns text[] language sql immutable set search_path = '' as $$
  select array['sirketler','tesisler','tedarikciler','faktor_paketleri','emisyon_faktorleri','malzemeler','sayaclar','ekipmanlar','urunler','urun_uretimleri','urun_receteleri','faaliyetler','sayac_okumalari','enerji_akislari','akis_adimlari','akis_baglantilari','urun_ayak_izleri',
    'arac_tipleri','nakliyeciler','guzergahlar','sevkiyatlar','sevkiyat_ayaklari','cbam_ayarlari','cbam_mallari','cbam_onculleri','gri_aciklamalari','baglantilar','sutun_eslemeleri','veri_aktarimlari']
$$;

-- Hazır özetlere sevkiyatlar da girer. Kendi aracın yakıtı faaliyetlerde sayıldığı için o ayaklar toplanmaz.
create or replace view public.aylik_emisyonlar with (security_invoker = true) as
  select f.sirket_id, f.donem, f.yil, f.ay, t.ad as tesis, f.kapsam, round(sum(f.kg_co2e) / 1000, 2) as ton_co2e
  from (select sirket_id, donem, yil, ay, tesis_id, kapsam, kg_co2e from public.faaliyetler
    union all select a.sirket_id, v.donem, v.yil, v.ay, v.tesis_id, a.kapsam, a.kg_co2e from public.sevkiyat_ayaklari a join public.sevkiyatlar v on v.sirket_id = a.sirket_id and v.id = a.sevkiyat_id where a.toplama_girer) f
  left join public.tesisler t on t.sirket_id = f.sirket_id and t.id = f.tesis_id group by f.sirket_id, f.donem, f.yil, f.ay, t.ad, f.kapsam;
create or replace view public.yillik_emisyonlar with (security_invoker = true) as
  select s.sirket_id, s.ad as sirket, f.yil, round(sum(f.kg_co2e) filter (where f.kapsam = 1) / 1000, 2) as kapsam1_ton, round(sum(f.kg_co2e) filter (where f.kapsam = 2) / 1000, 2) as kapsam2_ton,
    round(sum(f.kg_co2e) filter (where f.kapsam = 3) / 1000, 2) as kapsam3_ton, round(sum(f.kg_co2e) / 1000, 2) as toplam_ton
  from (select sirket_id, yil, kapsam, kg_co2e from public.faaliyetler
    union all select a.sirket_id, v.yil, a.kapsam, a.kg_co2e from public.sevkiyat_ayaklari a join public.sevkiyatlar v on v.sirket_id = a.sirket_id and v.id = a.sevkiyat_id where a.toplama_girer) f
  join public.sirketler s on s.sirket_id = f.sirket_id group by s.sirket_id, s.ad, f.yil;

-- Yetkiler ve yaprak şemasındaki görünümler
do $$
declare t text; r text; n text;
begin
  foreach t in array array['arac_tipleri','nakliyeciler','guzergahlar','sevkiyatlar','sevkiyat_ayaklari'] loop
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

comment on table public.arac_tipleri is 'Bir ton yükü bir kilometre taşımanın emisyonu. "kutuphane" işaretli satırın değeri programla gelir; kendi değerinizi yazarken işareti kaldırın';
comment on table public.nakliyeciler is 'Sevkiyatları taşıyan lojistik firmaları';
comment on table public.guzergahlar is 'Çıkış, varış ve mesafe. Aynı yolu kullanan bütün sevkiyatlar buradan okur';
comment on table public.sevkiyatlar is 'Gelen, giden ve tesisler arası sevkiyatlar';
comment on table public.sevkiyat_ayaklari is 'Sevkiyatın yolu: kamyon, gemi, kamyon gibi her ayak bir satırdır';
comment on column public.sevkiyat_ayaklari.toplama_girer is 'Kendi aracınızda false: yakıtı Kapsam 1 yakıt kaydında sayılır, burada yalnızca bilgi olarak durur';
do $$
declare x text[];
begin
  foreach x slice 1 in array array[['sevkiyatlar','donem'], ['sevkiyatlar','yil'], ['sevkiyatlar','ay'], ['sevkiyatlar','ton_km'], ['sevkiyatlar','kg_co2e'], ['sevkiyatlar','kg_co2e_uretim_dahil'],
    ['sevkiyat_ayaklari','ton_km'], ['sevkiyat_ayaklari','kapsam'], ['sevkiyat_ayaklari','kapsam3_kategori'], ['sevkiyat_ayaklari','dayanak'], ['sevkiyat_ayaklari','kg_co2e'], ['sevkiyat_ayaklari','kg_co2e_uretim_dahil']]
  loop execute format('comment on column public.%I.%I is %L', x[1], x[2], 'Program hesaplar. Elle değiştirilen değer sonraki yenilemede düzelir'); end loop;
end $$;
