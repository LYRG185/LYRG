import { Timestamp } from 'firebase/firestore';

export const BOOTSTRAPPED_ADMIN_EMAIL = '';

export type RoomStatus = 'available' | 'booked' | 'maintenance';
export type RoomType = 'Standard' | 'Standard Plus' | 'Deluxe Room' | 'Family Room';
export type BookingStatus = 'pending' | 'active' | 'checked_out' | 'cancelled';
export type FoodCategory = 'Snacks' | 'Drinks';
export type ChargeType = 'room' | 'counter';
export type AdminRole = 'head_admin' | 'staff';
export type AdminView =
  | 'dashboard'
  | 'bookings'
  | 'schedules'
  | 'guests'
  | 'rooms'
  | 'duty'
  | 'payments'
  | 'analytics'
  | 'history'
  | 'backup'
  | 'settings';

export type AuditEventType =
  | 'login'
  | 'logout'
  | 'create'
  | 'update'
  | 'delete'
  | 'status_change'
  | 'discount'
  | 'sale'
  | 'sync'
  | 'setup';

export type AuditEntityType =
  | 'auth'
  | 'room'
  | 'booking'
  | 'foodItem'
  | 'foodOrder'
  | 'sheets'
  | 'duty'
  | 'system';

export const ROOM_TYPES: RoomType[] = [
  'Standard',
  'Standard Plus',
  'Deluxe Room',
  'Family Room',
];
export const FOOD_CATEGORIES: FoodCategory[] = ['Snacks', 'Drinks'];

export function normalizeRoomType(raw?: string): RoomType {
  if (raw === 'Standard Plus' || raw === 'Twin') return 'Standard Plus';
  if (raw === 'Deluxe Room' || raw === 'Deluxe' || raw === 'Suite') return 'Deluxe Room';
  if (raw === 'Family Room' || raw === 'Family') return 'Family Room';
  return 'Standard';
}

export const VALIDATION_LIMITS = {
  idMax: 128,
  roomNumberMax: 16,
  roomNameMax: 80,
  maintenanceNoteMax: 240,
  guestNameMax: 100,
  guestContactMax: 100,
  bookingNotesMax: 500,
  foodNameMax: 80,
  foodUnitMax: 24,
  foodSkuMax: 24,
  imageUrlMax: 300,
  maxRate: 1_000_000,
  maxPrice: 100_000,
  maxStock: 100_000,
  maxQuantity: 500,
  maxFloor: 50,
  maxCapacity: 20,
  maxNights: 365,
} as const;

export const VALIDATION_PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  optionalId: /^[a-zA-Z0-9_-]*$/,
  roomNumber: /^[A-Za-z0-9-]+$/,
  optionalRoomNumber: /^[A-Za-z0-9-]*$/,
  date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  optionalDate: /^$|^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  sku: /^[A-Za-z0-9\-_]+$/,
  imageUrl: /^$|^\/src\/assets\/images\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/,
} as const;

export interface RoomRecord {
  id: string;
  roomNumber: string;
  name: string;
  floor: number;
  roomType: RoomType;
  ratePerNight: number;
  capacity: number;
  status: RoomStatus;
  activeBookingId: string;
  currentGuestName: string;
  checkInDate: string;
  checkOutDate: string;
  maintenanceNote: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  updatedBy: string;
}

export interface BookingRecord {
  id: string;
  roomId: string;
  roomNumber: string;
  guestName: string;
  guestContact: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  guestCount: number;
  ratePerNight: number;
  roomTotal: number;
  foodTotal: number;
  seniorPwdDiscount?: boolean;
  discountAmount?: number;
  notes: string;
  status: BookingStatus;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FoodItemRecord {
  id: string;
  name: string;
  category: FoodCategory;
  unit: string;
  sku: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
  imageUrl: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  updatedBy: string;
}

export interface FoodOrderRecord {
  id: string;
  foodItemId: string;
  foodItemName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  chargeType: ChargeType;
  roomId: string;
  roomNumber: string;
  bookingId: string;
  createdBy: string;
  createdAt: Timestamp | null;
}

export interface RoomFormInput {
  roomNumber: string;
  name: string;
  floor: number;
  roomType: RoomType;
  ratePerNight: number;
  capacity: number;
  maintenanceNote?: string;
}

export interface BookingFormInput {
  roomId: string;
  guestName: string;
  guestContact: string;
  checkInDate: string;
  checkOutDate: string;
  guestCount: number;
  notes: string;
  seniorPwdDiscount?: boolean;
  initialStatus?: 'pending' | 'active';
}

export interface FoodItemFormInput {
  name: string;
  category: FoodCategory;
  unit: string;
  sku: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
  imageUrl: string;
}

export interface FoodSaleInput {
  foodItemId: string;
  quantity: number;
  chargeType: ChargeType;
  bookingId?: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: AdminRole;
  eventType: AuditEventType;
  entityType: AuditEntityType;
  entityId: string;
  entityLabel: string;
  summary: string;
  createdAt: Timestamp | null;
}

export interface SheetsSyncConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  autoSync: boolean;
  lastSyncedBy: string;
  lastSyncSummary: string;
  lastSyncedAt?: Timestamp | null;
  pendingSync?: boolean;
  pendingSyncNote?: string;
  pendingSyncAt?: Timestamp | null;
  updatedAt: Timestamp | null;
  updatedBy: string;
}

export type DutyStatus = 'scheduled' | 'on_duty' | 'completed' | 'absent' | 'off';

export const DUTY_STATUS_LABELS: Record<DutyStatus, string> = {
  scheduled: 'Scheduled',
  on_duty: 'On Duty',
  completed: 'Completed',
  absent: 'Absent',
  off: 'Day Off / Open',
};

export interface DutyShiftRecord {
  id: string;
  date: string;
  dayFrontDeskName: string;
  dayFrontDeskHours: string;
  dayFrontDeskStatus: DutyStatus;
  dayFrontDeskNote: string;
  nightFrontDeskName: string;
  nightFrontDeskHours: string;
  nightFrontDeskStatus: DutyStatus;
  nightFrontDeskNote: string;
  utilityName: string;
  utilityStatus: DutyStatus;
  utilityNote: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  updatedBy: string;
  updatedByName: string;
}

export interface DutyShiftFormInput {
  date: string;
  dayFrontDeskName: string;
  dayFrontDeskHours: string;
  dayFrontDeskStatus: DutyStatus;
  dayFrontDeskNote: string;
  nightFrontDeskName: string;
  nightFrontDeskHours: string;
  nightFrontDeskStatus: DutyStatus;
  nightFrontDeskNote: string;
  utilityName: string;
  utilityStatus: DutyStatus;
  utilityNote: string;
}
