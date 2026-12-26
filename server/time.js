// Timezone-independent Vietnam time (UTC+7) SQL expressions.
// Works identically on local Windows MySQL (+07:00), Linux MySQL (UTC), and TiDB Cloud (UTC).
export const VN_NOW = 'DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)';

export const fmt = col => `DATE_FORMAT(${col},'%H:%i %d/%m/%Y')`;

// Exact UTC epoch milliseconds corresponding to a stored Vietnam-local DATETIME column.
export const ms = col => `(TIMESTAMPDIFF(SECOND, '1970-01-01 07:00:00', ${col}) * 1000)`;

export const phaExpr = (moCol = 'gio_mo', dongCol = 'gio_dong') => `CASE
  WHEN ${VN_NOW} < ${moCol} THEN 'sap_mo'
  WHEN ${VN_NOW} > ${dongCol} THEN 'da_dong'
  ELSE 'dang_mo'
END`;

export const isOpenExpr = (moCol = 'gio_mo', dongCol = 'gio_dong') =>
  `(${VN_NOW} BETWEEN ${moCol} AND ${dongCol})`;

export const isClosedExpr = (dongCol = 'gio_dong') => `(${VN_NOW} > ${dongCol})`;

export const isNotClosedExpr = (dongCol = 'gio_dong') => `(${dongCol} >= ${VN_NOW})`;

export function vnDateString(date = new Date()) {
  const vnMs = date.getTime() + 7 * 3600 * 1000;
  const d = new Date(vnMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
