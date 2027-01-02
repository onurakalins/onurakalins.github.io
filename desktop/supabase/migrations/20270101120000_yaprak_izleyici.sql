-- İzleyici yetkisi: verileri görür ve rapor alır, kayıt değiştiremez. Denetçi ve doğrulayıcı için.
alter table yaprak.hesaplar drop constraint if exists hesaplar_yetki_check;
alter table yaprak.hesaplar add constraint hesaplar_yetki_check check (yetki in ('yonetici', 'kullanici', 'izleyici'));
