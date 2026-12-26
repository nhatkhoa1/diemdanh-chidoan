const p = (size = 20, cls = '', style) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className: cls,
  style,
  'aria-hidden': 'true',
});

export function BrandMark({ size = 44 }) {
  const pad = Math.max(3, Math.round(size * 0.08));
  const radius = Math.round(size * 0.28);
  return (
    <span
      className="brand-mark-box"
      style={{
        width: size,
        height: size,
        padding: pad,
        borderRadius: radius,
      }}
    >
      <img
        src="/logo-doan.png"
        alt="Huy hiệu Đoàn TNCS Hồ Chí Minh"
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </span>
  );
}

export const IconUser = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" /></svg>
);
export const IconLock = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
);
export const IconEye = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
);
export const IconEyeOff = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.3 4.3" /><path d="M6.6 6.6C3.9 8.5 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /></svg>
);
export const IconMapPin = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></svg>
);
export const IconCamera = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" /><circle cx="12" cy="13.5" r="3.5" /></svg>
);
export const IconSwitchCam = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></svg>
);
export const IconCheckCircle = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="12" cy="12" r="9" /><path d="M8.5 12.5l2.5 2.5 4.8-5.2" /></svg>
);
export const IconCheck = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconAlert = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M12 3L2 20h20L12 3z" /><path d="M12 10v4" /><path d="M12 17.5h.01" /></svg>
);
export const IconClock = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
);
export const IconCalendar = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>
);
export const IconHistory = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></svg>
);
export const IconShield = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M12 3l8 3.5V11c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V6.5L12 3z" /><path d="M9 12l2 2 4-4" /></svg>
);
export const IconLogOut = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5" /></svg>
);
export const IconChevronRight = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M9 6l6 6-6 6" /></svg>
);
export const IconArrowLeft = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></svg>
);
export const IconRefresh = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" /><path d="M21 3v5h-5" /></svg>
);
export const IconUsers = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6" /><path d="M16.5 5.2a3.2 3.2 0 0 1 0 5.6" /><path d="M18.5 13.5c1.8.8 3 2.6 3 5.5" /></svg>
);
export const IconMinus = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M5 12h14" /></svg>
);
export const IconPlus = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconX = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M18 6L6 18M6 6l12 12" /></svg>
);
export const IconHome = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" /></svg>
);
export const IconBan = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg>
);
export const IconExternal = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M14 4h6v6" /><path d="M20 4L10 14" /><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" /></svg>
);
export const IconImage = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="M21 15l-5-5L5 20" /></svg>
);
export const IconGrid = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
);
export const IconEdit = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
);
export const IconTrash = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></svg>
);
export const IconDownload = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>
);
export const IconKey = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="7.5" cy="15.5" r="4.5" /><path d="M21 2l-9.6 9.6" /><path d="M15.5 7.5l3 3L21 8" /></svg>
);
export const IconBarChart = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></svg>
);
export const IconSearch = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
);
export const IconCopy = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
);
export const IconClipboardCheck = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 2h6v4H9z" /><path d="M9 13l2 2 4-4" /></svg>
);
export const IconUserPlus = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="9" cy="8" r="4" /><path d="M2 20c0-3.8 3.2-6.5 7-6.5s7 2.7 7 6.5" /><path d="M19 8v6M16 11h6" /></svg>
);
export const IconCrosshair = ({ size, className, style }) => (
  <svg {...p(size, className, style)}><circle cx="12" cy="12" r="7" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="2" /></svg>
);
export const IconTrophy = ({ size, className, style }) => (
  <svg {...p(size, className, style)}>
    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
    <path d="M6 4h12v5a6 6 0 0 1-12 0V4z" />
    <path d="M12 15v4" />
    <path d="M8 21h8" />
    <path d="M9 19h6" />
  </svg>
);
