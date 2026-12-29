CREATE TABLE IF NOT EXISTS admin_diem_danh_thay (
  hoat_dong_id INT NOT NULL,
  chi_doan_id INT NOT NULL,
  admin_tai_khoan_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (hoat_dong_id, chi_doan_id),
  KEY idx_admin_diem_danh_thay_admin (admin_tai_khoan_id),
  CONSTRAINT fk_admin_diem_danh_thay_activity
    FOREIGN KEY (hoat_dong_id) REFERENCES hoat_dong (id) ON DELETE CASCADE,
  CONSTRAINT fk_admin_diem_danh_thay_branch
    FOREIGN KEY (chi_doan_id) REFERENCES chi_doan (id) ON DELETE CASCADE,
  CONSTRAINT fk_admin_diem_danh_thay_admin
    FOREIGN KEY (admin_tai_khoan_id) REFERENCES tai_khoan (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dang_ky_bu_chi_doan (
  chi_doan_id INT NOT NULL,
  hoat_dong_id INT DEFAULT NULL,
  trang_thai ENUM('cho_xep_lich', 'da_xep_lich', 'hoan_tat') NOT NULL DEFAULT 'cho_xep_lich',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at DATETIME DEFAULT NULL,
  PRIMARY KEY (chi_doan_id),
  KEY idx_dang_ky_bu_queue_status (trang_thai, created_at),
  KEY idx_dang_ky_bu_queue_activity (hoat_dong_id, trang_thai),
  CONSTRAINT fk_dang_ky_bu_queue_branch
    FOREIGN KEY (chi_doan_id) REFERENCES chi_doan (id) ON DELETE CASCADE,
  CONSTRAINT fk_dang_ky_bu_queue_activity
    FOREIGN KEY (hoat_dong_id) REFERENCES hoat_dong (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
