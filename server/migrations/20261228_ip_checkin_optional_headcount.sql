ALTER TABLE diem_danh
  MODIFY so_co_mat INT NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS diem_danh_ip_lock (
  hoat_dong_id BIGINT UNSIGNED NOT NULL,
  ip_hash CHAR(64) NOT NULL,
  chi_doan_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (hoat_dong_id, ip_hash),
  KEY idx_ip_lock_activity_branch (hoat_dong_id, chi_doan_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
