# Security Specification — Veranda Desk

## 1. Data Invariants
1. **Admin-Only Operational Access**: Every read and write on `rooms`, `bookings`, `foodItems`, `foodOrders`, and `meta` requires a verified signed-in Google account (`request.auth.token.email_verified == true`) that either matches the bootstrapped admin email (`lutherreign.gaquing@evsu.edu.ph`) or has an existing document in `/admins/{request.auth.uid}`.
2. **PII Isolation**: Guest contact details (`bookings.guestContact`) and guest names are strictly unreadable by unauthenticated or non-admin users.
3. **Referential Integrity**: A `booking` cannot be created unless its referenced `/rooms/{roomId}` exists. A `foodOrder` cannot be created unless its referenced `/foodItems/{foodItemId}` exists, and if `chargeType == 'room'`, its referenced `/bookings/{bookingId}` and `/rooms/{roomId}` must exist.
4. **Immutable Ledger & Audit Fields**: `createdAt`, `createdBy`, and `roomId` on `bookings` cannot change on update. `foodOrders` are immutable after creation (no updates permitted).
5. **Strict Key & Size Enforcements**: Every collection uses an explicit `isValid[Entity]` helper validating `hasAll` + `hasOnly` keys, exact types, numeric ranges, regex ID guards, and string `.size()` ceilings mirroring `firebase-blueprint.json`.
6. **Temporal Integrity**: `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
7. **Deletion Safety**: Rooms with `status == 'booked'` and bookings with `status == 'active'` cannot be deleted directly.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Room Read**: `GET /rooms/room-101` with `auth = null`.
2. **Email Spoofing**: `GET /bookings/b-1` with `email = "lutherreign.gaquing@evsu.edu.ph"`, `email_verified = false`.
3. **Non-Admin User Listing PII**: `LIST /bookings` by verified non-admin `alice@example.com`.
4. **Self-Assigned Admin Escalation**: `CREATE /admins/alice-uid` by `alice@example.com` with `{ uid: "alice-uid", email: "alice@example.com", role: "admin", ... }`.
5. **Shadow Field Injection (Room)**: `CREATE /rooms/r-101` by admin with extra key `{ ..., isFree: true }`.
6. **ID Poisoning**: `CREATE /rooms/bad..id..with..dots` or 200-char ID string.
7. **Client Timestamp Forgery**: `CREATE /bookings/b-1` by admin with `createdAt = Timestamp.fromDate(new Date('2020-01-01'))`.
8. **Orphaned Booking**: `CREATE /bookings/b-1` by admin pointing to non-existent `roomId = "room-ghost"`.
9. **Value Poisoning (Negative Stock)**: `UPDATE /foodItems/item-1` by admin with `{ stock: -5 }`.
10. **Image URL Injection**: `CREATE /foodItems/item-2` by admin with `imageUrl = "data:image/png;base64,iVBOR..."`.
11. **Ledger Tampering**: `UPDATE /foodOrders/ord-1` by admin trying to change `totalAmount`.
12. **Booked Room Deletion**: `DELETE /rooms/r-101` by admin while `existing().status == "booked"`.
