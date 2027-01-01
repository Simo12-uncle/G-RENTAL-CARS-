# Security Specification — G Rental Cars Limited

## Core Data Invariants

1. **Default-Deny & Zero-Trust Client Boundary**: All collections deny access by default unless explicitly permitted by validated ownership or verified administrator role lookup.
2. **Credential Isolation**: Password hashes (`scrypt` salted), session tokens, and password reset tokens never leave the server and are never exposed in public Firestore documents or client source code.
3. **Mandatory Customer Registration**: Bookings and payment submissions require an authenticated customer session and strictly enforce `customerId == caller`.
4. **M-Pesa Till 8198458 Exclusivity**: Only Till Number `8198458` is accepted. Every M-Pesa transaction code is globally unique across all payments and normalized to uppercase alphanumeric.
5. **Manual Admin Verification Only**: Customers can never transition a payment to `VERIFIED` or a booking to `CONFIRMED`. Only an authenticated Administrator who has completed initial password rotation may verify or reject payments.
6. **PII Isolation**: Customer email, phone, and identification numbers are accessible solely to the owning customer or verified administrators.
7. **Immutable Audit Trail**: Administrative decisions, login events, password changes, and verification notes are appended to `audit_logs` and cannot be modified or deleted by customers.

## Dirty Dozen Adversarial Payloads

1. Unauthenticated read of `/customers/{customerId}` -> Denied.
2. Customer A attempting to read Customer B's `/bookings/{bookingId}` -> Denied.
3. Customer attempting to write `status: "VERIFIED"` on `/payments/{paymentId}` -> Denied.
4. Customer attempting to write `status: "CONFIRMED"` on `/bookings/{bookingId}` -> Denied.
5. Duplicate M-Pesa transaction code submission (`TJK98A1B2C`) -> Denied (409 Conflict).
6. Payment submission specifying a non-official Till number (`tillNumber: "123456"`) -> Denied.
7. Shadow field injection (`isVerified: true` / `role: "SUPER_ADMIN"`) on customer registration -> Denied.
8. Unauthenticated or customer read of `/administrators/{adminId}` -> Denied.
9. Oversized ID poisoning (`id` > 128 chars or containing illegal characters) -> Denied.
10. Client-supplied booking total tampering (`totalAmountKes: 1`) -> Server recalculates authoritatively from `vehicle.dailyRateKes * days`.
11. Unverified email spoof claim on admin route -> Denied (server verifies database role and token).
12. Read/write attempt on `/password_resets/{resetId}` or `/customer_sessions/{sessionId}` via client SDK -> Denied.
