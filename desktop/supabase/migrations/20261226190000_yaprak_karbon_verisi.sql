-- Karbon verisinin okunabilir kopyası. Asıl veri programın çalıştığı bilgisayardadır; bu tabloları yaprak-veri işlevi doldurur.
-- Tablolar panelde hemen görünsün diye public şemasındadır. Satır güvenliği açıktır, kural ve Data API yetkisi yoktur:
-- yalnızca proje sahibi (panel, SQL, Power BI gibi doğrudan bağlantılar) ve işlev okuyabilir.

-- Verinin hangi programdan geldiği. Program bağlantısını kaldırırsa veri kalır, yeniden bağlanınca sürdürülür.
create table yaprak.veri_sahipleri (sirket_id uuid primary key, kutu text references yaprak.form_kutulari on delete set null, son_yazma timestamptz not null);
create index on yaprak.veri_sahipleri (kutu);
alter table yaprak.veri_sahipleri enable row level security;
revoke all on yaprak.veri_sahipleri from public;

create table public.sirketler (
  sirket_id uuid not null, id text not null, ad text, sektor text, adres text, ulke text, raporlama_yili int, temel_yil int, gwp_seti text, konsolidasyon text,
  primary key (sirket_id, id), unique (sirket_id)
);
create table public.tesisler (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, kod text, ad text, sehir text, ulke text, adres text, pay_yuzde numeric,
  primary key (sirket_id, id)
);
create table public.tedarikciler (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, kod text, ad text, ulke text,
  primary key (sirket_id, id)
);
create table public.emisyon_faktorleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, ad text, grup text, kapsam int, kapsam3_kategori int, birim text, kg_co2e_birim numeric,
  kaynak text, yil int, dogrulama text, tedarikci_id text, malzeme_id text, gecerli_ilk_ay text, gecerli_son_ay text, belge_no text,
  primary key (sirket_id, id)
);
create table public.malzemeler (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, kod text, ad text, birim text, faktor_id text, tedarikci_id text,
  primary key (sirket_id, id)
);
create table public.sayaclar (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, etiket text, ad text, tesis_id text, olculen text, birim text,
  primary key (sirket_id, id)
);
create table public.ekipmanlar (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, kod text, ad text, tesis_id text, tur text,
  primary key (sirket_id, id)
);
create table public.urunler (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, kod text, ad text, birim text, birim_kutle_kg numeric, tesis_id text, cn_kodu text,
  primary key (sirket_id, id)
);
create table public.urun_uretimleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, urun_id text not null, yil int, miktar numeric, birim text,
  primary key (sirket_id, id)
);
create table public.urun_receteleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, urun_id text not null, asama text, kalem text, miktar numeric, birim text, malzeme_id text, faktor_id text,
  primary key (sirket_id, id)
);
create table public.faaliyetler (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, donem text, yil int, ay int, tesis_id text, faktor_id text, malzeme_id text, tedarikci_id text,
  miktar numeric, birim text, kapsam int, kg_co2e numeric, kg_co2e_pazar numeric, enerji_gj numeric, veri_kaynagi text, belge_no text, aciklama text,
  primary key (sirket_id, id)
);
create table public.sayac_okumalari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, donem text, yil int, ay int, sayac_id text, etiket text, deger numeric, birim text, veri_kaynagi text,
  primary key (sirket_id, id)
);
create table public.enerji_akislari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, ad text, tesis_id text, yil int,
  primary key (sirket_id, id)
);
create table public.akis_adimlari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, akis_id text not null, ad text, tur text, sayac_id text, ekipman_id text, faktor_id text, kg_co2e numeric,
  primary key (sirket_id, id)
);
create table public.akis_baglantilari (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, akis_id text not null, kaynak_adim_id text not null, hedef_adim_id text not null, pay_yuzde numeric, kg_co2e numeric,
  primary key (sirket_id, id)
);
create table public.urun_ayak_izleri (
  sirket_id uuid not null references public.sirketler (sirket_id) on delete cascade, id text not null, urun_id text not null, yil int, birim text,
  hammadde_kg numeric, tedarik_tasimasi_kg numeric, uretim_kg numeric, dagitim_kg numeric, kullanim_kg numeric, omur_sonu_kg numeric, besikten_kapiya_kg numeric, besikten_mezara_kg numeric, tedarikci_verisi_yuzde numeric,
  primary key (sirket_id, id)
);

-- İlişkiler. Bir yazımda bütün tablolar birlikte değiştiği için denetim yazımın sonunda yapılır.
do $$
declare x text[];
begin
  foreach x slice 1 in array array[
    ['emisyon_faktorleri','tedarikci_id','tedarikciler'], ['emisyon_faktorleri','malzeme_id','malzemeler'], ['malzemeler','faktor_id','emisyon_faktorleri'], ['malzemeler','tedarikci_id','tedarikciler'],
    ['sayaclar','tesis_id','tesisler'], ['ekipmanlar','tesis_id','tesisler'], ['urunler','tesis_id','tesisler'], ['urun_uretimleri','urun_id','urunler'],
    ['urun_receteleri','urun_id','urunler'], ['urun_receteleri','malzeme_id','malzemeler'], ['urun_receteleri','faktor_id','emisyon_faktorleri'],
    ['faaliyetler','tesis_id','tesisler'], ['faaliyetler','faktor_id','emisyon_faktorleri'], ['faaliyetler','malzeme_id','malzemeler'], ['faaliyetler','tedarikci_id','tedarikciler'], ['sayac_okumalari','sayac_id','sayaclar'],
    ['enerji_akislari','tesis_id','tesisler'], ['akis_adimlari','akis_id','enerji_akislari'], ['akis_adimlari','sayac_id','sayaclar'], ['akis_adimlari','ekipman_id','ekipmanlar'], ['akis_adimlari','faktor_id','emisyon_faktorleri'],
    ['akis_baglantilari','akis_id','enerji_akislari'], ['akis_baglantilari','kaynak_adim_id','akis_adimlari'], ['akis_baglantilari','hedef_adim_id','akis_adimlari'], ['urun_ayak_izleri','urun_id','urunler']]
  loop
    execute format('alter table public.%1$I add constraint %4$I foreign key (sirket_id, %2$I) references public.%3$I (sirket_id, id) deferrable initially deferred', x[1], x[2], x[3], x[1] || '_' || x[2] || '_fkey');
    execute format('create index on public.%I (sirket_id, %I)', x[1], x[2]);
  end loop;
end $$;
create index on public.faaliyetler (sirket_id, donem);

-- Hazır özetler
create view public.aylik_emisyonlar with (security_invoker = true) as
  select f.sirket_id, f.donem, f.yil, f.ay, t.ad as tesis, f.kapsam, round(sum(f.kg_co2e) / 1000, 2) as ton_co2e
  from public.faaliyetler f left join public.tesisler t on t.sirket_id = f.sirket_id and t.id = f.tesis_id group by f.sirket_id, f.donem, f.yil, f.ay, t.ad, f.kapsam;
create view public.yillik_emisyonlar with (security_invoker = true) as
  select s.sirket_id, s.ad as sirket, f.yil, round(sum(f.kg_co2e) filter (where f.kapsam = 1) / 1000, 2) as kapsam1_ton, round(sum(f.kg_co2e) filter (where f.kapsam = 2) / 1000, 2) as kapsam2_ton,
    round(sum(f.kg_co2e) filter (where f.kapsam = 3) / 1000, 2) as kapsam3_ton, round(sum(f.kg_co2e) / 1000, 2) as toplam_ton
  from public.faaliyetler f join public.sirketler s on s.sirket_id = f.sirket_id group by s.sirket_id, s.ad, f.yil;

/** Programın gönderdiği tablo adlarının tek listesi */
create function yaprak.veri_tablolari() returns text[] language sql immutable set search_path = '' as $$
  select array['sirketler','tesisler','tedarikciler','emisyon_faktorleri','malzemeler','sayaclar','ekipmanlar','urunler','urun_uretimleri','urun_receteleri','faaliyetler','sayac_okumalari','enerji_akislari','akis_adimlari','akis_baglantilari','urun_ayak_izleri']
$$;

do $$
declare t text; r text;
begin
  foreach t in array yaprak.veri_tablolari() || array['aylik_emisyonlar','yillik_emisyonlar'] loop
    if t not like '%lik_emisyonlar' then execute format('alter table public.%I enable row level security', t); end if;
    execute format('revoke all on public.%I from public', t);
    foreach r in array array['anon','authenticated'] loop
      if exists (select 1 from pg_catalog.pg_roles where rolname = r) then execute format('revoke all on public.%I from %I', t, r); end if;
    end loop;
  end loop;
end $$;

-- Tabloları gelen kopyayla aynı yapar: değişen ve kalkan satır silinir, eksik satır eklenir, aynı satıra dokunulmaz.
create function yaprak.veri_yaz(p_sirket uuid, p_veri jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare t text; n int; sonuc jsonb := '{}';
begin
  foreach t in array yaprak.veri_tablolari() loop
    if jsonb_typeof(p_veri -> t) is distinct from 'array' then raise exception 'eksik tablo: %', t; end if;
  end loop;
  set constraints all deferred;
  foreach t in array yaprak.veri_tablolari() loop
    -- Şirket satırı silinirse bağlı bütün kayıtlar da silinirdi; o yalnızca güncellenir
    if t = 'sirketler' then
      insert into public.sirketler select r.* from jsonb_array_elements(p_veri -> t) e cross join lateral jsonb_populate_record(null::public.sirketler, e || jsonb_build_object('sirket_id', p_sirket, 'id', 'sirket')) r limit 1
        on conflict (sirket_id, id) do update set ad = excluded.ad, sektor = excluded.sektor, adres = excluded.adres, ulke = excluded.ulke, raporlama_yili = excluded.raporlama_yili, temel_yil = excluded.temel_yil, gwp_seti = excluded.gwp_seti, konsolidasyon = excluded.konsolidasyon;
    else
      execute format('with g as materialized (select r.* from jsonb_array_elements($2) e cross join lateral jsonb_populate_record(null::public.%1$I, e || jsonb_build_object(''sirket_id'', $1)) r)
        delete from public.%1$I x where x.sirket_id = $1 and not exists (select 1 from g where g.id = x.id and to_jsonb(g) = to_jsonb(x))', t) using p_sirket, p_veri -> t;
      execute format('insert into public.%1$I select r.* from jsonb_array_elements($2) e cross join lateral jsonb_populate_record(null::public.%1$I, e || jsonb_build_object(''sirket_id'', $1)) r on conflict do nothing', t) using p_sirket, p_veri -> t;
    end if;
    execute format('select count(*)::int from public.%I where sirket_id = $1', t) into n using p_sirket;
    sonuc := sonuc || jsonb_build_object(t, n);
  end loop;
  set constraints all immediate;
  return sonuc;
end $$;
revoke all on function yaprak.veri_tablolari(), yaprak.veri_yaz(uuid, jsonb) from public;

do $$
declare x text[];
begin
  foreach x slice 1 in array array[['sirketler','Yaprak programının yazdığı şirketler'], ['tesisler','Tesisler (ana veri)'], ['tedarikciler','Tedarikçiler (ana veri)'], ['emisyon_faktorleri','Hesapta kullanılan emisyon faktörleri ve onaylı tedarikçi değerleri'],
    ['malzemeler','Satın alınan malzemeler (ana veri)'], ['sayaclar','Sayaçlar (ana veri)'], ['ekipmanlar','Üretim adımları ve altyapı (ana veri)'], ['urunler','Ürünler (ana veri)'], ['urun_uretimleri','Yıllık üretim miktarları'], ['urun_receteleri','Bir birim ürünün malzeme, taşıma ve ömür sonu kalemleri'],
    ['faaliyetler','Aylık tüketim ve alımlar, hesaplanan emisyonlarıyla'], ['sayac_okumalari','Aylık sayaç okumaları'], ['enerji_akislari','Enerji akışları'], ['akis_adimlari','Akıştaki kaynak, sayaç, altyapı ve üretim adımları'], ['akis_baglantilari','Akıştaki hatlar ve taşıdıkları emisyon'], ['urun_ayak_izleri','Bir birim ürünün karbon ayak izi, kg CO2e']]
  loop execute format('comment on table public.%I is %L', x[1], x[2]); end loop;
end $$;
