export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseDate: string, days: number): string {
  const parts = baseDate.split('-').map(Number);
  const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateNights(checkIn: string, checkOut: string): number {
  const [y1, m1, d1] = checkIn.split('-').map(Number);
  const [y2, m2, d2] = checkOut.split('-').map(Number);
  if (!y1 || !y2) return 1;
  const start = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const end = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  const diff = Math.round((end - start) / 86_400_000);
  return Math.max(1, diff);
}

export function calculateRoomPricing(
  ratePerNight: number,
  nights: number,
  seniorPwdDiscount: boolean
): { grossTotal: number; discountAmount: number; roomTotal: number } {
  const safeRate = Number.isFinite(ratePerNight) && ratePerNight >= 0 ? ratePerNight : 0;
  const safeNights = Math.max(1, Math.round(Number(nights) || 1));
  const grossTotal = Math.round(safeRate * safeNights * 100) / 100;
  const discountAmount = seniorPwdDiscount ? Math.round(grossTotal * 0.2 * 100) / 100 : 0;
  const roomTotal = Math.round((grossTotal - discountAmount) * 100) / 100;
  return { grossTotal, discountAmount, roomTotal };
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function generateDocId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${safePrefix}-${Date.now().toString(36)}-${rand}`;
}

export function sanitizeString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function sanitizeIdSegment(value: string, maxLen: number): string {
  return value
    .trim()
    .replace(/[^A-Za-z0-9\-_]/g, '')
    .slice(0, maxLen);
}

export const GENERATED_FOOD_IMAGES = [
  {
    label: 'Club Sandwich',
    url: '/src/assets/images/food_club_sandwich_1797944385174.jpg',
  },
  {
    label: 'Iced Caramel Latte',
    url: '/src/assets/images/food_iced_coffee_1797944385138.jpg',
  },
  {
    label: 'Fresh Pastries',
    url: '/src/assets/images/food_pastry_box_1797944384834.jpg',
  },
  {
    label: 'Tropical Fruit Bowl',
    url: '/src/assets/images/food_fruit_bowl_1797944386509.jpg',
  },
] as const;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function shortBookingCode(id: string): string {
  const cleaned = id.replace(/^bkg-/, '').toUpperCase();
  return `#BK-${cleaned.slice(-4).padStart(4, '0')}`;
}

export const LOBBY_HERO_IMAGE = '/src/assets/images/sign_in_lobby_1797944386630.jpg';
