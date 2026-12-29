ALTER TABLE chi_doan
  ADD COLUMN khoi ENUM('dan_cu', 'truong_hoc') NOT NULL DEFAULT 'dan_cu' AFTER id,
  DROP INDEX ten,
  DROP INDEX ma,
  ADD UNIQUE KEY uq_chi_doan_khoi_ten (khoi, ten),
  ADD UNIQUE KEY uq_chi_doan_khoi_ma (khoi, ma);

ALTER TABLE hoat_dong
  ADD COLUMN khoi ENUM('dan_cu', 'truong_hoc') NOT NULL DEFAULT 'dan_cu' AFTER loai;
