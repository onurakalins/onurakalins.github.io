-- Karbon tabloları yaprak şemasında da aynı adlarla görünür. Bunlar görünümdür: veri yalnızca public şemasında durur, iki yer ayrışamaz.
-- public tablosuna sütun eklenirse buradaki görünüm de yeniden kurulmalıdır.
do $$
declare t text; r text;
begin
  foreach t in array yaprak.veri_tablolari() || array['aylik_emisyonlar','yillik_emisyonlar'] loop
    execute format('create view yaprak.%1$I with (security_invoker = true) as select * from public.%1$I', t);
    execute format('comment on view yaprak.%1$I is %2$L', t, 'public.' || t || ' tablosunun görünümü');
    execute format('revoke all on yaprak.%I from public', t);
    foreach r in array array['anon','authenticated'] loop
      if exists (select 1 from pg_catalog.pg_roles where rolname = r) then execute format('revoke all on yaprak.%I from %I', t, r); end if;
    end loop;
  end loop;
end $$;
