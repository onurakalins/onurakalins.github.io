-- Kurtarma koduyla giren yönetici, posta çalışmasa da adres doğrulamadan programa girebilir.
alter table yaprak.oturumlar add column kurtarma boolean not null default false;
