-- Karbon verisinin asıl yeri artık bu tablolardır. Program açılışta ve "Yenile" ile buradan okur, değişen alanları buraya yazar.
-- Bilgisayardaki dosya internetsiz çalışma için ön bellektir. Sütunların karşılığı src/engine/veritabani.ts dosyasındadır.

-- Var olan tablolara programın kalan alanları
alter table public.sirketler add iletisim text, add temel_yil_kapsam1_t numeric, add temel_yil_kapsam2_t numeric, add temel_yil_kapsam3_t numeric, add temel_yil_gerekcesi text, add hedef_yili int, add hedef_kapsam12_yuzde numeric, add hedef_kapsam3_yuzde numeric,
  add ciro_milyon_tl numeric, add calisan_sayisi numeric, add gri_surumu text, add ornek_veri boolean;
alter table public.tesisler add unlocode text, add enlem text, add boylam text;
alter table public.tedarikciler add iletisim text;
alter table public.malzemeler add birim_katsayisi numeric;
alter table public.urunler add akis_id text;
alter table public.urun_receteleri add sira int;
alter table public.faaliyetler add pazar_faktoru numeric, add aktarim_id text, add baglanti_id text, add gecici boolean;
alter table public.sayac_okumalari add aktarim_id text, add baglanti_id text, add gecici boolean;
alter table public.emisyon_faktorleri add kutuphane boolean, add hesap_turu text, add ncv_gj numeric, add co2_kg_gj numeric, add ch4_g_gj numeric, add n2o_g_gj numeric, add biyojenik boolean, add dogrudan_kg_co2e numeric, add dogrudan_gj numeric, add gaz text, add gaz_karisimi jsonb,
  add enerji_turu text, add diger_adlar jsonb, add paket_id text, add paket_kodu text, add belge_turu text, add yontem text, add sinir text, add nakliye_dahil boolean, add dogrulayan text, add mense_ulke text, add ureten_tesis text, add cn_kodu text,
  add cbam_dogrudan numeric, add cbam_dolayli numeric, add hesap_dokumu text, add dosya text, add onay_zamani timestamptz;
alter table public.akis_adimlari add sira int, add x numeric, add y numeric, add simge text, add miktar_kaynagi text, add miktar numeric, add elle_kg_co2e numeric, add etiket text, add okuma numeric, add okuma_kaynagi text, add birim text, add cikti_toplami numeric, add urunler jsonb;
alter table public.akis_baglantilari add sira int;

-- Yeni tablolar
create table public.faktor_paketleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, ad text, kaynak text, yil int, surum text, dosya text, yuklenme timestamptz,
  primary key (sirket_id, id)
);
create table public.cbam_ayarlari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, isletmeci text, sicil_no text, tesis_id text, sicil_tesis_kimligi text, dogrulayici text, sertifika_fiyati numeric, sebeke_faktoru numeric,
  primary key (sirket_id, id)
);
create table public.cbam_mallari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, sira int, urun_id text, cn_kodu text, sektor text, uretim_rotasi text, ihracat_t numeric, varsayilan_deger numeric, kiyas_degeri numeric, odenen_karbon_fiyati numeric, ad_en text, uretim_rotasi_en text,
  primary key (sirket_id, id)
);
create table public.cbam_onculleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, sira int, mal_id text not null, ad text, ad_en text, cn_kodu text, ulke text, oran numeric, dogrudan_see numeric, dolayli_see numeric, dayanak text, ureten_tesis text,
  primary key (sirket_id, id)
);
create table public.gri_aciklamalari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, metin text,
  primary key (sirket_id, id)
);
create table public.baglantilar (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, ad text, tur text, adres text, kimlik_dogrulama text, kullanici_adi text, ana_veri_turu text, son_calisma timestamptz, son_durum text, son_duzey text, son_otomatik timestamptz, durdurulma_nedeni text,
  takvim jsonb, esleme jsonb, ayrintilar jsonb,
  primary key (sirket_id, id)
);
create table public.sutun_eslemeleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, ad text, sutunlar jsonb, esleme jsonb,
  primary key (sirket_id, id)
);
create table public.veri_aktarimlari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, zaman timestamptz, ad text, kaynak text, tur text, aktarilan int, atlanan int,
  primary key (sirket_id, id)
);
-- Yalnızca eklenir: kim, neyi, ne zaman değiştirdi
create table public.islem_gunlugu (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, bilgisayar text, sira bigint, zaman timestamptz, kullanici text, ad_soyad text, islem text, kayit_turu text, kayit text, degisiklikler jsonb, kaynak text, ozet text,
  primary key (sirket_id, id)
);
create index on public.islem_gunlugu (sirket_id, zaman desc);

-- Panelden elle satır eklenirken kimlik yazmak gerekmesin
do $$
declare t text;
begin
  foreach t in array array['tesisler','tedarikciler','malzemeler','sayaclar','ekipmanlar','urunler','urun_uretimleri','urun_receteleri','faaliyetler','sayac_okumalari','emisyon_faktorleri','enerji_akislari','akis_adimlari','akis_baglantilari','cbam_mallari','cbam_onculleri'] loop
    execute format('alter table public.%I alter id set default gen_random_uuid()::text', t);
  end loop;
end $$;

-- Panelden yazılan geçersiz değer programa ulaşmadan reddedilsin
alter table public.faaliyetler alter donem set not null;
alter table public.sayac_okumalari alter donem set not null, add check (etiket is not null or sayac_id is not null);
alter table public.sutun_eslemeleri alter esleme set not null;
alter table public.faaliyetler add check (donem ~ '^\d{4}-(0[1-9]|1[0-2])$'), add check (veri_kaynagi in ('Elle','Excel','Sistem'));
alter table public.sayac_okumalari add check (donem ~ '^\d{4}-(0[1-9]|1[0-2])$'), add check (veri_kaynagi in ('Elle','Excel','Sistem'));
alter table public.sirketler add check (gwp_seti in ('AR6','AR5')), add check (konsolidasyon in ('operasyonel','finansal','sermaye')), add check (gri_surumu in ('2025','2016'));
alter table public.ekipmanlar add check (tur in ('Altyapı','Üretim adımı'));
alter table public.akis_adimlari add check (tur in ('Kaynak','Sayaç','Altyapı','Üretim adımı')), add check (miktar_kaynagi in ('Elle','Faaliyet verisi')), add check (okuma_kaynagi in ('Elle','Sayaç okuması'));
alter table public.urun_receteleri add check (asama in ('Hammadde','Tedarik taşıması','Üretim','Dağıtım','Kullanım','Ömür sonu'));
alter table public.emisyon_faktorleri add check (kapsam in (1,2,3)), add check (hesap_turu in ('Yakıt','Doğrudan','Gaz')), add check (enerji_turu in ('Yakıt','Elektrik','Isı')), add check (yontem in ('Tedarikçi beyanı','Üretim verisinden hesap')), add check (sinir in ('Beşikten kapıya','Daha dar')),
  add check (dogrulama in ('Standart','Veri tabanı','Doğrulanmalı','Kuruluşun değeri','Paket','Tedarikçi belgesi')), add check (gecerli_ilk_ay ~ '^\d{4}-(0[1-9]|1[0-2])$'), add check (gecerli_son_ay ~ '^\d{4}-(0[1-9]|1[0-2])$');
alter table public.cbam_mallari add check (sektor in ('Demir çelik','Alüminyum','Çimento','Gübre','Hidrojen'));
alter table public.cbam_onculleri add check (dayanak in ('Gerçek','Varsayılan'));
alter table public.veri_aktarimlari add check (kaynak in ('Elle','Excel','Sistem')), add check (tur in ('Faaliyet','Sayaç okuması','Üretim'));

do $$
declare x text[];
begin
  foreach x slice 1 in array array[['urunler','akis_id','enerji_akislari'], ['emisyon_faktorleri','paket_id','faktor_paketleri'], ['cbam_ayarlari','tesis_id','tesisler'], ['cbam_mallari','urun_id','urunler'], ['cbam_onculleri','mal_id','cbam_mallari']] loop
    execute format('alter table public.%1$I add constraint %4$I foreign key (sirket_id, %2$I) references public.%3$I (sirket_id, id) deferrable initially deferred', x[1], x[2], x[3], x[1] || '_' || x[2] || '_fkey');
    execute format('create index on public.%I (sirket_id, %I)', x[1], x[2]);
  end loop;
end $$;

-- Üst kayıt silinince ona ait satırlar da silinir. Tesis, malzeme gibi paylaşılan kayıtlar kullanıldıkları sürece panelden silinemez.
do $$
declare x text[];
begin
  foreach x slice 1 in array array[['urun_uretimleri','urun_id','urunler'], ['urun_receteleri','urun_id','urunler'], ['urun_ayak_izleri','urun_id','urunler'], ['akis_adimlari','akis_id','enerji_akislari'], ['akis_baglantilari','akis_id','enerji_akislari'],
    ['akis_baglantilari','kaynak_adim_id','akis_adimlari'], ['akis_baglantilari','hedef_adim_id','akis_adimlari'], ['cbam_onculleri','mal_id','cbam_mallari']] loop
    execute format('alter table public.%1$I drop constraint %4$I, add constraint %4$I foreign key (sirket_id, %2$I) references public.%3$I (sirket_id, id) on delete cascade deferrable initially deferred', x[1], x[2], x[3], x[1] || '_' || x[2] || '_fkey');
  end loop;
end $$;

-- Panelden değiştirilen kütüphane faktörü kuruluşun kendi değeri sayılır; program kendi yazımında bu kuralı kapatır.
create function yaprak.faktor_elle() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('yaprak.program', true), '') <> '' then return new; end if;
  if new.kg_co2e_birim is distinct from old.kg_co2e_birim and new.hesap_turu = 'Doğrudan' and new.dogrudan_kg_co2e is not distinct from old.dogrudan_kg_co2e then new.dogrudan_kg_co2e := new.kg_co2e_birim; end if;
  if new.kutuphane and (new.ncv_gj, new.co2_kg_gj, new.ch4_g_gj, new.n2o_g_gj, new.dogrudan_kg_co2e, new.dogrudan_gj, new.gaz_karisimi) is distinct from (old.ncv_gj, old.co2_kg_gj, old.ch4_g_gj, old.n2o_g_gj, old.dogrudan_kg_co2e, old.dogrudan_gj, old.gaz_karisimi) then new.dogrulama := 'Kuruluşun değeri'; end if;
  return new;
end $$;
create trigger faktor_elle before update on public.emisyon_faktorleri for each row execute function yaprak.faktor_elle();

create or replace function yaprak.veri_tablolari() returns text[] language sql immutable set search_path = '' as $$
  select array['sirketler','tesisler','tedarikciler','faktor_paketleri','emisyon_faktorleri','malzemeler','sayaclar','ekipmanlar','urunler','urun_uretimleri','urun_receteleri','faaliyetler','sayac_okumalari','enerji_akislari','akis_adimlari','akis_baglantilari','urun_ayak_izleri',
    'cbam_ayarlari','cbam_mallari','cbam_onculleri','gri_aciklamalari','baglantilar','sutun_eslemeleri','veri_aktarimlari']
$$;

drop function yaprak.veri_yaz(uuid, jsonb);
-- Değişiklikleri yazar, istenirse şirketin bütün satırlarını döndürür.
-- p_degisiklik: { tablo: { ekle: [bütün satır], degistir: [id ve yalnızca değişen sütunlar], sil: [id] } }
-- "degistir" yalnızca gelen sütunlara dokunur: aynı satırın başka sütununda yapılan değişiklik korunur, silinmiş satır geri gelmez.
create function yaprak.veri_esitle(p_sirket uuid, p_degisiklik jsonb, p_oku boolean) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare t text; d jsonb; s jsonb := jsonb_build_object('sirket_id', p_sirket); kur text; satirlar jsonb; sonuc jsonb := '{}'; f record;
begin
  -- Aynı şirkete aynı anda iki bilgisayar yazmasın
  perform pg_advisory_xact_lock(hashtextextended(p_sirket::text, 0));
  perform set_config('yaprak.program', '1', true);
  set constraints all deferred;
  foreach t in array yaprak.veri_tablolari() loop
    d := p_degisiklik -> t;
    continue when d is null;
    select string_agg(format('%1$I = excluded.%1$I', attname), ', ') into kur from pg_catalog.pg_attribute where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attname not in ('sirket_id', 'id');
    if t <> 'sirketler' then execute format('delete from public.%I where sirket_id = $1 and id in (select jsonb_array_elements_text($2))', t) using p_sirket, coalesce(d -> 'sil', '[]'); end if;
    execute format('insert into public.%1$I select r.* from jsonb_array_elements($1) e cross join lateral jsonb_populate_record(null::public.%1$I, e || $2) r on conflict (sirket_id, id) do update set %2$s', t, kur) using coalesce(d -> 'ekle', '[]'), s;
    execute format('insert into public.%1$I select r.* from jsonb_array_elements($1) e join public.%1$I satir on satir.sirket_id = $3 and satir.id = e ->> ''id'' cross join lateral jsonb_populate_record(satir, e || $2) r on conflict (sirket_id, id) do update set %2$s', t, kur) using coalesce(d -> 'degistir', '[]'), s, p_sirket;
  end loop;
  -- Arada başka bir bilgisayarın sildiği kayda bakan satırlar: bağ zorunluysa satır kalkar, değilse bağ boşalır
  if p_degisiklik <> '{}' then
    for f in select c.conrelid::regclass::text tablo, c.confrelid::regclass::text hedef, a.attname sutun, a.attnotnull zorunlu from pg_catalog.pg_constraint c join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[2]
      where c.contype = 'f' and cardinality(c.conkey) = 2 and c.condeferrable and c.conrelid in (select format('public.%I', x)::regclass from unnest(yaprak.veri_tablolari()) x) order by a.attnotnull loop
      execute format(case when f.zorunlu then 'delete from %1$s satir' else 'update %1$s satir set %3$I = null' end || ' where satir.sirket_id = $1 and satir.%3$I is not null and not exists (select 1 from %2$s h where h.sirket_id = satir.sirket_id and h.id = satir.%3$I)', f.tablo, f.hedef, f.sutun) using p_sirket;
    end loop;
  end if;
  set constraints all immediate;
  if p_oku then
    foreach t in array yaprak.veri_tablolari() loop
      execute format('select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(satir) - ''sirket_id'')), ''[]'') from public.%I satir where sirket_id = $1', t) into satirlar using p_sirket;
      sonuc := sonuc || jsonb_build_object(t, satirlar);
    end loop;
  end if;
  return sonuc;
end $$;
revoke all on function yaprak.veri_esitle(uuid, jsonb, boolean), yaprak.faktor_elle() from public;
-- 1: 0.22 sürümünün tek yönlü kopyası, 2: asıl veri
alter table yaprak.veri_sahipleri add surum int not null default 1;

-- Yetkiler ve yaprak şemasındaki görünümler
do $$
declare t text; r text; n text;
begin
  foreach t in array yaprak.veri_tablolari() || array['islem_gunlugu'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create or replace view yaprak.%1$I with (security_invoker = true) as select * from public.%1$I', t);
    execute format('comment on view yaprak.%1$I is %2$L', t, 'public.' || t || ' tablosunun görünümü');
    foreach n in array array['public', 'yaprak'] loop
      execute format('revoke all on %I.%I from public', n, t);
      foreach r in array array['anon', 'authenticated'] loop
        if exists (select 1 from pg_catalog.pg_roles where rolname = r) then execute format('revoke all on %I.%I from %I', n, t, r); end if;
      end loop;
    end loop;
  end loop;
end $$;

do $$
declare x text[];
begin
  foreach x slice 1 in array array[['emisyon_faktorleri','Faktör kütüphanesi, yüklenen paketler, eklenen faktörler ve onaylı tedarikçi değerleri'], ['faktor_paketleri','Dışarıdan yüklenen faktör paketleri'], ['cbam_ayarlari','CBAM işletmeci ve tesis bilgileri'], ['cbam_mallari','CBAM kapsamındaki ürünler'], ['cbam_onculleri','CBAM mallarının öncül malzemeleri'],
    ['gri_aciklamalari','GRI raporuna yazılan açıklamalar, id açıklama maddesidir'], ['baglantilar','SAP ve diğer sistem bağlantıları. Şifreler burada durmaz'], ['sutun_eslemeleri','Excel dosyaları için saklanan sütun eşlemeleri'], ['veri_aktarimlari','Yapılan veri aktarımları'], ['islem_gunlugu','Kim, neyi, ne zaman değiştirdi. Yalnızca eklenir']]
  loop execute format('comment on table public.%I is %L', x[1], x[2]); end loop;
end $$;
do $$
declare x text[];
begin
  foreach x slice 1 in array array[['emisyon_faktorleri','kg_co2e_birim'], ['faaliyetler','yil'], ['faaliyetler','ay'], ['faaliyetler','birim'], ['faaliyetler','kapsam'], ['faaliyetler','kg_co2e'], ['faaliyetler','kg_co2e_pazar'], ['faaliyetler','enerji_gj'], ['sayac_okumalari','yil'], ['sayac_okumalari','ay'], ['sayac_okumalari','birim'],
    ['urun_uretimleri','birim'], ['urun_receteleri','birim'], ['akis_adimlari','kg_co2e'], ['akis_baglantilari','pay_yuzde'], ['akis_baglantilari','kg_co2e']]
  loop execute format('comment on column public.%I.%I is %L', x[1], x[2], 'Program hesaplar. Elle değiştirilen değer sonraki yenilemede düzelir'); end loop;
end $$;
comment on table public.urun_ayak_izleri is 'Bir birim ürünün karbon ayak izi, kg CO2e. Program hesaplar';
comment on column public.emisyon_faktorleri.dogrulama is 'Kütüphane faktöründe "Kuruluşun değeri" yazıyorsa hesapta bu satırdaki değer kullanılır, yazmıyorsa programın kütüphanesindeki';
comment on table yaprak.veri_sahipleri is 'Şirketi en son hangi programın yazdığı';
