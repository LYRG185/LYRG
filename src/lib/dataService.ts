import {
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BookingFormInput,
  FoodItemFormInput,
  FoodSaleInput,
  RoomFormInput,
  RoomRecord,
  VALIDATION_LIMITS,
  VALIDATION_PATTERNS,
} from '../types/models';
import { logAuditEvent } from './auditService';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  addDaysIso,
  calculateNights,
  calculateRoomPricing,
  generateDocId,
  sanitizeIdSegment,
  sanitizeString,
  todayIso,
} from './format';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('You must be signed in as an authorized administrator.');
  }
  return uid;
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function clampMoney(val: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n * 100) / 100);
}

function assertImageUrl(url: string): string {
  const cleaned = url.trim().slice(0, VALIDATION_LIMITS.imageUrlMax);
  if (!VALIDATION_PATTERNS.imageUrl.test(cleaned)) return '';
  return cleaned;
}

export async function createRoom(input: RoomFormInput): Promise<string> {
  const uid = requireUid();
  const roomNumber = sanitizeString(input.roomNumber, VALIDATION_LIMITS.roomNumberMax).replace(
    /[^A-Za-z0-9-]/g,
    ''
  );
  if (!roomNumber) throw new Error('Room number must contain letters, numbers, or dashes.');
  const name =
    sanitizeString(input.name, VALIDATION_LIMITS.roomNameMax) ||
    `${input.roomType} ${roomNumber}`;

  const id = generateDocId(`room-${roomNumber.toLowerCase()}`);
  const path = `rooms/${id}`;
  try {
    await setDoc(doc(db, 'rooms', id), {
      roomNumber,
      name,
      floor: clampInt(input.floor, 1, VALIDATION_LIMITS.maxFloor),
      roomType: input.roomType,
      ratePerNight: clampMoney(input.ratePerNight, VALIDATION_LIMITS.maxRate),
      capacity: clampInt(input.capacity, 1, VALIDATION_LIMITS.maxCapacity),
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: sanitizeString(
        input.maintenanceNote ?? '',
        VALIDATION_LIMITS.maintenanceNoteMax
      ),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    void logAuditEvent({
      eventType: 'create',
      entityType: 'room',
      entityId: id,
      entityLabel: `Room ${roomNumber}`,
      summary: `Added Room ${roomNumber} (${input.roomType}, $${clampMoney(input.ratePerNight, VALIDATION_LIMITS.maxRate).toFixed(2)}/nt, Floor ${clampInt(input.floor, 1, VALIDATION_LIMITS.maxFloor)})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRoomDetails(roomId: string, input: RoomFormInput): Promise<void> {
  const uid = requireUid();
  const roomNumber = sanitizeString(input.roomNumber, VALIDATION_LIMITS.roomNumberMax).replace(
    /[^A-Za-z0-9-]/g,
    ''
  );
  if (!roomNumber) throw new Error('Room number is required.');
  const name =
    sanitizeString(input.name, VALIDATION_LIMITS.roomNameMax) ||
    `${input.roomType} ${roomNumber}`;

  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      roomNumber,
      name,
      floor: clampInt(input.floor, 1, VALIDATION_LIMITS.maxFloor),
      roomType: input.roomType,
      ratePerNight: clampMoney(input.ratePerNight, VALIDATION_LIMITS.maxRate),
      capacity: clampInt(input.capacity, 1, VALIDATION_LIMITS.maxCapacity),
      maintenanceNote: sanitizeString(
        input.maintenanceNote ?? '',
        VALIDATION_LIMITS.maintenanceNoteMax
      ),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    void logAuditEvent({
      eventType: 'update',
      entityType: 'room',
      entityId: roomId,
      entityLabel: `Room ${roomNumber}`,
      summary: `Updated Room ${roomNumber} (${input.roomType}, $${clampMoney(input.ratePerNight, VALIDATION_LIMITS.maxRate).toFixed(2)}/nt, up to ${clampInt(input.capacity, 1, VALIDATION_LIMITS.maxCapacity)} guests)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setRoomMaintenance(
  room: RoomRecord,
  note: string
): Promise<void> {
  const uid = requireUid();
  if (room.status === 'booked') {
    throw new Error('Check out or cancel the active guest before placing this room under maintenance.');
  }
  const path = `rooms/${room.id}`;
  try {
    await updateDoc(doc(db, 'rooms', room.id), {
      status: 'maintenance',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: sanitizeString(note || 'Scheduled inspection & servicing', VALIDATION_LIMITS.maintenanceNoteMax),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    void logAuditEvent({
      eventType: 'status_change',
      entityType: 'room',
      entityId: room.id,
      entityLabel: `Room ${room.roomNumber}`,
      summary: `Marked Room ${room.roomNumber} under maintenance${note ? `: ${sanitizeString(note, 120)}` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markRoomAvailable(roomId: string): Promise<void> {
  const uid = requireUid();
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: '',
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    void logAuditEvent({
      eventType: 'status_change',
      entityType: 'room',
      entityId: roomId,
      entityLabel: roomId,
      summary: `Marked room (${roomId}) as available`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRoom(roomId: string): Promise<void> {
  requireUid();
  const path = `rooms/${roomId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId));
    void logAuditEvent({
      eventType: 'delete',
      entityType: 'room',
      entityId: roomId,
      entityLabel: roomId,
      summary: `Removed room (${roomId}) from establishment`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createBooking(input: BookingFormInput): Promise<string> {
  const uid = requireUid();
  const guestName = sanitizeString(input.guestName, VALIDATION_LIMITS.guestNameMax);
  if (!guestName) throw new Error('Guest name is required.');
  if (!VALIDATION_PATTERNS.date.test(input.checkInDate) || !VALIDATION_PATTERNS.date.test(input.checkOutDate)) {
    throw new Error('Please choose valid check-in and check-out dates.');
  }
  if (input.checkOutDate <= input.checkInDate) {
    throw new Error('Check-out date must be after check-in date.');
  }

  const bookingId = generateDocId('bkg');
  const roomRef = doc(db, 'rooms', input.roomId);
  const bookingRef = doc(db, 'bookings', bookingId);

  try {
    await runTransaction(db, async (tx) => {
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists()) {
        throw new Error('Selected room no longer exists.');
      }
      const roomData = roomSnap.data();
      if (roomData.status === 'booked') {
        throw new Error(`Room ${roomData.roomNumber} is already booked.`);
      }
      if (roomData.status === 'maintenance') {
        throw new Error(`Room ${roomData.roomNumber} is under maintenance and cannot be booked.`);
      }

      const nights = clampInt(
        calculateNights(input.checkInDate, input.checkOutDate),
        1,
        VALIDATION_LIMITS.maxNights
      );
      const rate = clampMoney(Number(roomData.ratePerNight), VALIDATION_LIMITS.maxRate);
      const seniorPwdDiscount = Boolean(input.seniorPwdDiscount);
      const { discountAmount, roomTotal } = calculateRoomPricing(rate, nights, seniorPwdDiscount);

      const initialStatus: 'pending' | 'active' = input.initialStatus === 'pending' ? 'pending' : 'active';

      tx.set(bookingRef, {
        roomId: input.roomId,
        roomNumber: String(roomData.roomNumber),
        guestName,
        guestContact: sanitizeString(input.guestContact, VALIDATION_LIMITS.guestContactMax),
        checkInDate: input.checkInDate,
        checkOutDate: input.checkOutDate,
        nights,
        guestCount: clampInt(input.guestCount, 1, VALIDATION_LIMITS.maxCapacity),
        ratePerNight: rate,
        roomTotal,
        foodTotal: 0,
        seniorPwdDiscount,
        discountAmount,
        notes: sanitizeString(input.notes, VALIDATION_LIMITS.bookingNotesMax),
        status: initialStatus,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (initialStatus === 'active') {
        tx.update(roomRef, {
          status: 'booked',
          activeBookingId: bookingId,
          currentGuestName: guestName,
          checkInDate: input.checkInDate,
          checkOutDate: input.checkOutDate,
          maintenanceNote: '',
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }
    });
    void logAuditEvent({
      eventType: 'create',
      entityType: 'booking',
      entityId: bookingId,
      entityLabel: guestName,
      summary: `Created ${input.initialStatus === 'pending' ? 'pending' : 'confirmed'} booking for ${guestName} (${input.checkInDate} to ${input.checkOutDate}${input.seniorPwdDiscount ? ', SC/PWD -20%' : ''})`,
    });
    return bookingId;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `bookings/${bookingId}`);
  }
}

export async function updateActiveBooking(
  bookingId: string,
  roomId: string,
  updates: {
    guestName: string;
    guestContact: string;
    checkInDate: string;
    checkOutDate: string;
    guestCount: number;
    seniorPwdDiscount?: boolean;
    notes: string;
  }
): Promise<void> {
  const uid = requireUid();
  const guestName = sanitizeString(updates.guestName, VALIDATION_LIMITS.guestNameMax);
  if (!guestName) throw new Error('Guest name is required.');
  if (updates.checkOutDate <= updates.checkInDate) {
    throw new Error('Check-out date must be after check-in date.');
  }

  const bookingRef = doc(db, 'bookings', bookingId);
  const roomRef = doc(db, 'rooms', roomId);

  try {
    await runTransaction(db, async (tx) => {
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) throw new Error('Booking record not found.');
      const bData = bSnap.data();
      const lockedRate = clampMoney(Number(bData.ratePerNight), VALIDATION_LIMITS.maxRate);
      const nights = clampInt(
        calculateNights(updates.checkInDate, updates.checkOutDate),
        1,
        VALIDATION_LIMITS.maxNights
      );
      const seniorPwdDiscount =
        updates.seniorPwdDiscount !== undefined
          ? Boolean(updates.seniorPwdDiscount)
          : Boolean(bData.seniorPwdDiscount);
      const { discountAmount, roomTotal } = calculateRoomPricing(
        lockedRate,
        nights,
        seniorPwdDiscount
      );

      tx.update(bookingRef, {
        guestName,
        guestContact: sanitizeString(updates.guestContact, VALIDATION_LIMITS.guestContactMax),
        checkInDate: updates.checkInDate,
        checkOutDate: updates.checkOutDate,
        nights,
        guestCount: clampInt(updates.guestCount, 1, VALIDATION_LIMITS.maxCapacity),
        seniorPwdDiscount,
        discountAmount,
        roomTotal,
        notes: sanitizeString(updates.notes, VALIDATION_LIMITS.bookingNotesMax),
        updatedAt: serverTimestamp(),
      });
      tx.update(roomRef, {
        status: 'booked',
        activeBookingId: bookingId,
        currentGuestName: guestName,
        checkInDate: updates.checkInDate,
        checkOutDate: updates.checkOutDate,
        maintenanceNote: '',
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    });
    void logAuditEvent({
      eventType: 'update',
      entityType: 'booking',
      entityId: bookingId,
      entityLabel: guestName,
      summary: `Updated stay for ${guestName} (${updates.checkInDate} to ${updates.checkOutDate}${updates.seniorPwdDiscount ? ', SC/PWD -20%' : ''})`,
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function toggleBookingSeniorPwdDiscount(
  bookingId: string,
  enabled: boolean
): Promise<void> {
  requireUid();
  const bookingRef = doc(db, 'bookings', bookingId);
  try {
    await runTransaction(db, async (tx) => {
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) throw new Error('Booking record not found.');
      const bData = bSnap.data();
      if (bData.status !== 'pending' && bData.status !== 'active') {
        throw new Error('Discount can only be changed on pending or active bookings.');
      }
      const lockedRate = clampMoney(Number(bData.ratePerNight), VALIDATION_LIMITS.maxRate);
      const nights = clampInt(Number(bData.nights) || 1, 1, VALIDATION_LIMITS.maxNights);
      const { discountAmount, roomTotal } = calculateRoomPricing(lockedRate, nights, enabled);
      tx.update(bookingRef, {
        seniorPwdDiscount: enabled,
        discountAmount,
        roomTotal,
        updatedAt: serverTimestamp(),
      });
    });
    void logAuditEvent({
      eventType: 'discount',
      entityType: 'booking',
      entityId: bookingId,
      entityLabel: bookingId,
      summary: enabled
        ? 'Applied Senior Citizen / PWD 20% discount to booking'
        : 'Removed Senior Citizen / PWD 20% discount from booking',
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function approvePendingBooking(
  bookingId: string,
  roomId: string
): Promise<void> {
  const uid = requireUid();
  const bookingRef = doc(db, 'bookings', bookingId);
  const roomRef = doc(db, 'rooms', roomId);

  try {
    await runTransaction(db, async (tx) => {
      const [bSnap, rSnap] = await Promise.all([tx.get(bookingRef), tx.get(roomRef)]);
      if (!bSnap.exists()) throw new Error('Booking record not found.');
      if (!rSnap.exists()) throw new Error('Room record not found.');

      const bData = bSnap.data();
      const rData = rSnap.data();
      if (bData.status !== 'pending') {
        throw new Error('Only pending reservations can be approved.');
      }
      if (rData.status === 'booked') {
        throw new Error(`Room ${rData.roomNumber} is currently booked.`);
      }
      if (rData.status === 'maintenance') {
        throw new Error(`Room ${rData.roomNumber} is under maintenance and cannot be assigned.`);
      }

      tx.update(bookingRef, {
        status: 'active',
        updatedAt: serverTimestamp(),
      });

      tx.update(roomRef, {
        status: 'booked',
        activeBookingId: bookingId,
        currentGuestName: String(bData.guestName),
        checkInDate: String(bData.checkInDate),
        checkOutDate: String(bData.checkOutDate),
        maintenanceNote: '',
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    });
    void logAuditEvent({
      eventType: 'status_change',
      entityType: 'booking',
      entityId: bookingId,
      entityLabel: bookingId,
      summary: `Approved pending booking and assigned room (${roomId})`,
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function closeBooking(
  bookingId: string,
  roomId: string,
  targetStatus: 'checked_out' | 'cancelled',
  noteAppend?: string
): Promise<void> {
  const uid = requireUid();
  const bookingRef = doc(db, 'bookings', bookingId);
  const roomRef = doc(db, 'rooms', roomId);

  try {
    await runTransaction(db, async (tx) => {
      const [bSnap, rSnap] = await Promise.all([tx.get(bookingRef), tx.get(roomRef)]);
      if (!bSnap.exists()) {
        throw new Error('Booking record not found.');
      }
      const existingNotes = String(bSnap.data().notes ?? '');
      const nextNotes = noteAppend
        ? sanitizeString(
            existingNotes ? `${existingNotes}\n${noteAppend}` : noteAppend,
            VALIDATION_LIMITS.bookingNotesMax
          )
        : existingNotes;

      tx.update(bookingRef, {
        status: targetStatus,
        notes: nextNotes,
        updatedAt: serverTimestamp(),
      });

      if (rSnap.exists() && rSnap.data().activeBookingId === bookingId) {
        tx.update(roomRef, {
          status: 'available',
          activeBookingId: '',
          currentGuestName: '',
          checkInDate: '',
          checkOutDate: '',
          maintenanceNote: '',
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }
    });
    void logAuditEvent({
      eventType: 'status_change',
      entityType: 'booking',
      entityId: bookingId,
      entityLabel: bookingId,
      summary:
        targetStatus === 'checked_out'
          ? 'Checked out guest and released room to available'
          : 'Cancelled reservation and released room to available',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function createFoodItem(input: FoodItemFormInput): Promise<string> {
  const uid = requireUid();
  const name = sanitizeString(input.name, VALIDATION_LIMITS.foodNameMax);
  if (!name) throw new Error('Food item name is required.');
  const unit = sanitizeString(input.unit, VALIDATION_LIMITS.foodUnitMax) || 'unit';
  const sku =
    sanitizeIdSegment(input.sku, VALIDATION_LIMITS.foodSkuMax) ||
    `ITEM-${Date.now().toString(36).toUpperCase().slice(-5)}`;

  const id = generateDocId('food');
  try {
    await setDoc(doc(db, 'foodItems', id), {
      name,
      category: input.category,
      unit,
      sku,
      price: clampMoney(input.price, VALIDATION_LIMITS.maxPrice),
      stock: clampInt(input.stock, 0, VALIDATION_LIMITS.maxStock),
      lowStockThreshold: clampInt(input.lowStockThreshold, 0, 10_000),
      imageUrl: assertImageUrl(input.imageUrl),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    void logAuditEvent({
      eventType: 'create',
      entityType: 'foodItem',
      entityId: id,
      entityLabel: name,
      summary: `Added ${input.category} item "${name}" ($${clampMoney(input.price, VALIDATION_LIMITS.maxPrice).toFixed(2)}, stock ${clampInt(input.stock, 0, VALIDATION_LIMITS.maxStock)})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `foodItems/${id}`);
  }
}

export async function updateFoodItem(itemId: string, input: FoodItemFormInput): Promise<void> {
  const uid = requireUid();
  const name = sanitizeString(input.name, VALIDATION_LIMITS.foodNameMax);
  if (!name) throw new Error('Food item name is required.');
  const unit = sanitizeString(input.unit, VALIDATION_LIMITS.foodUnitMax) || 'unit';
  const sku = sanitizeIdSegment(input.sku, VALIDATION_LIMITS.foodSkuMax) || 'ITEM';

  try {
    await updateDoc(doc(db, 'foodItems', itemId), {
      name,
      category: input.category,
      unit,
      sku,
      price: clampMoney(input.price, VALIDATION_LIMITS.maxPrice),
      stock: clampInt(input.stock, 0, VALIDATION_LIMITS.maxStock),
      lowStockThreshold: clampInt(input.lowStockThreshold, 0, 10_000),
      imageUrl: assertImageUrl(input.imageUrl),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    void logAuditEvent({
      eventType: 'update',
      entityType: 'foodItem',
      entityId: itemId,
      entityLabel: name,
      summary: `Updated "${name}" (${input.category}, $${clampMoney(input.price, VALIDATION_LIMITS.maxPrice).toFixed(2)}, stock ${clampInt(input.stock, 0, VALIDATION_LIMITS.maxStock)})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `foodItems/${itemId}`);
  }
}

export async function adjustFoodStock(itemId: string, delta: number): Promise<void> {
  const uid = requireUid();
  const itemRef = doc(db, 'foodItems', itemId);
  let itemName = itemId;
  let nextStock = 0;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      if (!snap.exists()) throw new Error('Food item no longer exists.');
      itemName = String(snap.data().name ?? itemId);
      const current = Number(snap.data().stock) || 0;
      const next = clampInt(current + delta, 0, VALIDATION_LIMITS.maxStock);
      nextStock = next;
      tx.update(itemRef, {
        stock: next,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    });
    void logAuditEvent({
      eventType: 'update',
      entityType: 'foodItem',
      entityId: itemId,
      entityLabel: itemName,
      summary: `Adjusted stock for "${itemName}" by ${delta >= 0 ? `+${delta}` : delta} (now ${nextStock})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `foodItems/${itemId}`);
  }
}

export async function deleteFoodItem(itemId: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'foodItems', itemId));
    void logAuditEvent({
      eventType: 'delete',
      entityType: 'foodItem',
      entityId: itemId,
      entityLabel: itemId,
      summary: `Deleted inventory item (${itemId})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `foodItems/${itemId}`);
  }
}

export async function recordFoodSale(input: FoodSaleInput): Promise<string> {
  const uid = requireUid();
  const quantity = clampInt(input.quantity, 1, VALIDATION_LIMITS.maxQuantity);
  const orderId = generateDocId('ord');
  const itemRef = doc(db, 'foodItems', input.foodItemId);
  const orderRef = doc(db, 'foodOrders', orderId);

  let saleSummary = '';
  let saleLabel = '';
  try {
    await runTransaction(db, async (tx) => {
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists()) {
        throw new Error('Food item no longer exists.');
      }
      const itemData = itemSnap.data();
      const currentStock = Number(itemData.stock) || 0;
      if (currentStock < quantity) {
        throw new Error(`Only ${currentStock} ${itemData.unit} left in stock.`);
      }

      const unitPrice = clampMoney(Number(itemData.price), VALIDATION_LIMITS.maxPrice);
      const totalAmount = clampMoney(unitPrice * quantity, 50_000_000);

      let roomId = '';
      let roomNumber = '';
      let bookingId = '';

      if (input.chargeType === 'room') {
        if (!input.bookingId) {
          throw new Error('Please choose a booked room to charge.');
        }
        const bookingRef = doc(db, 'bookings', input.bookingId);
        const bookingSnap = await tx.get(bookingRef);
        if (!bookingSnap.exists() || bookingSnap.data().status !== 'active') {
          throw new Error('Selected booking is no longer active.');
        }
        const bData = bookingSnap.data();
        bookingId = input.bookingId;
        roomId = String(bData.roomId);
        roomNumber = String(bData.roomNumber);

        const nextFoodTotal = clampMoney((Number(bData.foodTotal) || 0) + totalAmount, 10_000_000);
        tx.update(bookingRef, {
          foodTotal: nextFoodTotal,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(itemRef, {
        stock: currentStock - quantity,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      tx.set(orderRef, {
        foodItemId: input.foodItemId,
        foodItemName: String(itemData.name),
        quantity,
        unitPrice,
        totalAmount,
        chargeType: input.chargeType,
        roomId,
        roomNumber,
        bookingId,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });

      saleLabel = String(itemData.name);
      saleSummary =
        input.chargeType === 'room'
          ? `Sold ${quantity}× ${saleLabel} ($${totalAmount.toFixed(2)}) charged to Room ${roomNumber}`
          : `Sold ${quantity}× ${saleLabel} ($${totalAmount.toFixed(2)}) at counter`;
    });
    if (saleSummary) {
      void logAuditEvent({
        eventType: 'sale',
        entityType: 'foodOrder',
        entityId: orderId,
        entityLabel: saleLabel,
        summary: saleSummary,
      });
    }
    return orderId;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `foodOrders/${orderId}`);
  }
}

export async function seedSampleEstablishmentData(): Promise<void> {
  const uid = requireUid();
  const metaRef = doc(db, 'meta', 'bootstrap');
  try {
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists()) {
      throw new Error('Sample setup has already been initialized for this establishment.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been initialized')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, 'meta/bootstrap');
  }

  const today = todayIso();
  const plus2 = addDaysIso(today, 2);
  const plus3 = addDaysIso(today, 3);
  const minus1 = addDaysIso(today, -1);

  const batch = writeBatch(db);

  // 8 rooms across 2 floors (available, booked, under maintenance)
  const sampleRooms = [
    {
      id: 'room-101',
      roomNumber: '101',
      name: 'Standard 101',
      floor: 1,
      roomType: 'Standard',
      ratePerNight: 110,
      capacity: 2,
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: '',
    },
    {
      id: 'room-102',
      roomNumber: '102',
      name: 'Standard Plus 102',
      floor: 1,
      roomType: 'Standard Plus',
      ratePerNight: 125,
      capacity: 2,
      status: 'booked',
      activeBookingId: 'bkg-sample-102',
      currentGuestName: 'Hannah Reyes',
      checkInDate: today,
      checkOutDate: plus2,
      maintenanceNote: '',
    },
    {
      id: 'room-103',
      roomNumber: '103',
      name: 'Deluxe Room 103',
      floor: 1,
      roomType: 'Deluxe Room',
      ratePerNight: 155,
      capacity: 2,
      status: 'maintenance',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: 'AC filter servicing and faucet gasket replacement',
    },
    {
      id: 'room-104',
      roomNumber: '104',
      name: 'Standard 104',
      floor: 1,
      roomType: 'Standard',
      ratePerNight: 115,
      capacity: 2,
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: '',
    },
    {
      id: 'room-201',
      roomNumber: '201',
      name: 'Deluxe Room 201',
      floor: 2,
      roomType: 'Deluxe Room',
      ratePerNight: 165,
      capacity: 2,
      status: 'booked',
      activeBookingId: 'bkg-sample-201',
      currentGuestName: 'Daniel Santos',
      checkInDate: minus1,
      checkOutDate: plus3,
      maintenanceNote: '',
    },
    {
      id: 'room-202',
      roomNumber: '202',
      name: 'Deluxe Room 202',
      floor: 2,
      roomType: 'Deluxe Room',
      ratePerNight: 240,
      capacity: 4,
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: '',
    },
    {
      id: 'room-203',
      roomNumber: '203',
      name: 'Family Room 203',
      floor: 2,
      roomType: 'Family Room',
      ratePerNight: 210,
      capacity: 5,
      status: 'booked',
      activeBookingId: 'bkg-sample-203',
      currentGuestName: 'Claire Mendoza',
      checkInDate: today,
      checkOutDate: plus3,
      maintenanceNote: '',
    },
    {
      id: 'room-204',
      roomNumber: '204',
      name: 'Standard Plus 204',
      floor: 2,
      roomType: 'Standard Plus',
      ratePerNight: 130,
      capacity: 2,
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: '',
    },
  ];

  for (const r of sampleRooms) {
    batch.set(doc(db, 'rooms', r.id), {
      roomNumber: r.roomNumber,
      name: r.name,
      floor: r.floor,
      roomType: r.roomType,
      ratePerNight: r.ratePerNight,
      capacity: r.capacity,
      status: r.status,
      activeBookingId: r.activeBookingId,
      currentGuestName: r.currentGuestName,
      checkInDate: r.checkInDate,
      checkOutDate: r.checkOutDate,
      maintenanceNote: r.maintenanceNote,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }

  // Matching active bookings for the 3 booked rooms
  const sampleBookings = [
    {
      id: 'bkg-sample-102',
      roomId: 'room-102',
      roomNumber: '102',
      guestName: 'Hannah Reyes',
      guestContact: '0917-555-0142',
      checkInDate: today,
      checkOutDate: plus2,
      nights: 2,
      guestCount: 2,
      ratePerNight: 125,
      roomTotal: 250,
      foodTotal: 0,
      notes: 'Requested early breakfast tray at 7:30 AM.',
    },
    {
      id: 'bkg-sample-201',
      roomId: 'room-201',
      roomNumber: '201',
      guestName: 'Daniel Santos',
      guestContact: '0928-555-0188',
      checkInDate: minus1,
      checkOutDate: plus3,
      nights: 4,
      guestCount: 2,
      ratePerNight: 165,
      roomTotal: 660,
      foodTotal: 0,
      notes: 'Airport transfer confirmed on check-out morning.',
    },
    {
      id: 'bkg-sample-203',
      roomId: 'room-203',
      roomNumber: '203',
      guestName: 'Claire Mendoza',
      guestContact: '0915-555-0194',
      checkInDate: today,
      checkOutDate: plus3,
      nights: 3,
      guestCount: 4,
      ratePerNight: 210,
      roomTotal: 630,
      foodTotal: 0,
      notes: 'Extra crib delivered to room.',
      status: 'active' as const,
    },
    {
      id: 'bkg-sample-101',
      roomId: 'room-101',
      roomNumber: '101',
      guestName: 'Marco Villanueva',
      guestContact: '0918-555-0166',
      checkInDate: today,
      checkOutDate: plus2,
      nights: 2,
      guestCount: 2,
      ratePerNight: 110,
      roomTotal: 220,
      foodTotal: 0,
      notes: 'Awaiting front-desk approval for evening check-in.',
      status: 'pending' as const,
    },
  ];

  for (const b of sampleBookings) {
    batch.set(doc(db, 'bookings', b.id), {
      roomId: b.roomId,
      roomNumber: b.roomNumber,
      guestName: b.guestName,
      guestContact: b.guestContact,
      checkInDate: b.checkInDate,
      checkOutDate: b.checkOutDate,
      nights: b.nights,
      guestCount: b.guestCount,
      ratePerNight: b.ratePerNight,
      roomTotal: b.roomTotal,
      foodTotal: b.foodTotal,
      notes: b.notes,
      status: b.status ?? 'active',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Snacks & Drinks inventory items only
  const sampleFoods = [
    {
      id: 'food-iced-latte',
      name: 'Iced Caramel Latte',
      category: 'Drinks',
      unit: 'glass',
      sku: 'DR-001',
      price: 5.25,
      stock: 32,
      lowStockThreshold: 8,
      imageUrl: '/src/assets/images/food_iced_coffee_1797944385138.jpg',
    },
    {
      id: 'food-mineral-water',
      name: 'Sparkling Mineral Water',
      category: 'Drinks',
      unit: 'bottle',
      sku: 'DR-002',
      price: 2.5,
      stock: 48,
      lowStockThreshold: 12,
      imageUrl: '',
    },
    {
      id: 'food-bottled-tea',
      name: 'Chilled Lemon Iced Tea',
      category: 'Drinks',
      unit: 'bottle',
      sku: 'DR-003',
      price: 3.0,
      stock: 6,
      lowStockThreshold: 8,
      imageUrl: '',
    },
    {
      id: 'food-salted-chips',
      name: 'Kettle Sea-Salt Chips',
      category: 'Snacks',
      unit: 'pack',
      sku: 'SN-001',
      price: 3.25,
      stock: 4,
      lowStockThreshold: 8,
      imageUrl: '',
    },
    {
      id: 'food-roasted-nuts',
      name: 'Honey Roasted Almonds',
      category: 'Snacks',
      unit: 'tin',
      sku: 'SN-002',
      price: 4.75,
      stock: 15,
      lowStockThreshold: 5,
      imageUrl: '',
    },
    {
      id: 'food-butter-croissant',
      name: 'Butter Croissant Pack',
      category: 'Snacks',
      unit: 'pack',
      sku: 'SN-003',
      price: 6.0,
      stock: 12,
      lowStockThreshold: 5,
      imageUrl: '/src/assets/images/food_pastry_box_1797944384834.jpg',
    },
  ];

  for (const f of sampleFoods) {
    batch.set(doc(db, 'foodItems', f.id), {
      name: f.name,
      category: f.category,
      unit: f.unit,
      sku: f.sku,
      price: f.price,
      stock: f.stock,
      lowStockThreshold: f.lowStockThreshold,
      imageUrl: f.imageUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }

  batch.set(metaRef, {
    seededBy: uid,
    seededAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void logAuditEvent({
      eventType: 'setup',
      entityType: 'system',
      entityId: 'bootstrap',
      entityLabel: 'Sample Setup',
      summary: 'Initialized 8 sample rooms, sample bookings, and 6 snacks & drinks items',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch:seedSampleEstablishmentData');
  }
}

export async function createEightDefaultRooms(existingRooms: RoomRecord[]): Promise<number> {
  const uid = requireUid();
  const existingNums = new Set(existingRooms.map((r) => r.roomNumber.trim()));
  const existingIds = new Set(existingRooms.map((r) => r.id));

  const defaults = [
    { id: 'room-101', roomNumber: '101', name: 'Standard 101', floor: 1, roomType: 'Standard', ratePerNight: 110, capacity: 2 },
    { id: 'room-102', roomNumber: '102', name: 'Standard Plus 102', floor: 1, roomType: 'Standard Plus', ratePerNight: 125, capacity: 2 },
    { id: 'room-103', roomNumber: '103', name: 'Deluxe Room 103', floor: 1, roomType: 'Deluxe Room', ratePerNight: 155, capacity: 2 },
    { id: 'room-104', roomNumber: '104', name: 'Standard 104', floor: 1, roomType: 'Standard', ratePerNight: 115, capacity: 2 },
    { id: 'room-201', roomNumber: '201', name: 'Deluxe Room 201', floor: 2, roomType: 'Deluxe Room', ratePerNight: 165, capacity: 2 },
    { id: 'room-202', roomNumber: '202', name: 'Deluxe Room 202', floor: 2, roomType: 'Deluxe Room', ratePerNight: 240, capacity: 4 },
    { id: 'room-203', roomNumber: '203', name: 'Family Room 203', floor: 2, roomType: 'Family Room', ratePerNight: 210, capacity: 5 },
    { id: 'room-204', roomNumber: '204', name: 'Standard Plus 204', floor: 2, roomType: 'Standard Plus', ratePerNight: 130, capacity: 2 },
  ] as const;

  const missing = defaults.filter(
    (r) => !existingNums.has(r.roomNumber) && !existingIds.has(r.id)
  );
  if (missing.length === 0) return 0;

  const batch = writeBatch(db);
  for (const r of missing) {
    batch.set(doc(db, 'rooms', r.id), {
      roomNumber: r.roomNumber,
      name: r.name,
      floor: r.floor,
      roomType: r.roomType,
      ratePerNight: r.ratePerNight,
      capacity: r.capacity,
      status: 'available',
      activeBookingId: '',
      currentGuestName: '',
      checkInDate: '',
      checkOutDate: '',
      maintenanceNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }

  try {
    await batch.commit();
    void logAuditEvent({
      eventType: 'setup',
      entityType: 'room',
      entityId: 'default-8',
      entityLabel: '8 Default Rooms',
      summary: `Created ${missing.length} default room(s) (101–104, 201–204)`,
    });
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch:createEightDefaultRooms');
  }
}

export async function ensureHeadAdminRecord(email: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !email) return;
  const adminRef = doc(db, 'admins', uid);
  try {
    const snap = await getDoc(adminRef);
    if (!snap.exists()) {
      await setDoc(adminRef, {
        uid,
        email: sanitizeString(email.toLowerCase(), 160),
        role: 'admin',
        addedBy: uid,
        createdAt: serverTimestamp(),
      });
    } else if (snap.data()?.role !== 'admin') {
      await updateDoc(adminRef, {
        role: 'admin',
        email: sanitizeString(email.toLowerCase(), 160),
      });
    }
  } catch {
    // Non-fatal: bootstrapped email already grants Head Admin access in rules
  }
}
