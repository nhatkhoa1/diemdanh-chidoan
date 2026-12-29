CREATE TABLE IF NOT EXISTS diem_danh_thiet_bi_lock (
  hoat_dong_id INT NOT NULL,
  device_hash CHAR(64) NOT NULL,
  chi_doan_id INT NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (hoat_dong_id, device_hash),
  KEY idx_thiet_bi_lock_activity_branch (hoat_dong_id, chi_doan_id),
  CONSTRAINT fk_thiet_bi_lock_activity
    FOREIGN KEY (hoat_dong_id) REFERENCES hoat_dong (id) ON DELETE CASCADE,
  CONSTRAINT fk_thiet_bi_lock_branch
    FOREIGN KEY (chi_doan_id) REFERENCES chi_doan (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS diem_danh_canh_bao (
  id INT NOT NULL AUTO_INCREMENT,
  hoat_dong_id INT NOT NULL,
  chi_doan_nguon_id INT NOT NULL,
  chi_doan_dich_id INT NOT NULL,
  loai ENUM('trung_thiet_bi', 'trung_ip') NOT NULL,
  so_lan INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_canh_bao_pair (hoat_dong_id, chi_doan_nguon_id, chi_doan_dich_id, loai),
  KEY idx_canh_bao_activity (hoat_dong_id, updated_at),
  CONSTRAINT fk_canh_bao_activity
    FOREIGN KEY (hoat_dong_id) REFERENCES hoat_dong (id) ON DELETE CASCADE,
  CONSTRAINT fk_canh_bao_nguon
    FOREIGN KEY (chi_doan_nguon_id) REFERENCES chi_doan (id) ON DELETE CASCADE,
  CONSTRAINT fk_canh_bao_dich
    FOREIGN KEY (chi_doan_dich_id) REFERENCES chi_doan (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
