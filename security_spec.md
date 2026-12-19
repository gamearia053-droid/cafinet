# Security Specification — CafenetYar Firestore Rules

## 1. Data Invariants
- Every single-document operation validates path ID format (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
- Only verified admins (`gamearia053@gmail.com` with `email_verified == true`, or a record in `/admins/{uid}`) can read/write PII collections (`customers`, `orders`, `documents`, `invoices`, `botLogs`, `settings`).
- Customers browsing the public portal can read active catalog entries in `/services` and look up non-PII status in `/publicOrders/{trackingCode}` by exact ID (`list` is strictly denied).
- Orders created by verified non-admin signed-in users must set `ownerId == request.auth.uid`, `status == 'pending'`, `paymentStatus == 'unpaid'`, and reference an existing serviceId.
- Subcollection `/orders/{orderId}/documents/{docId}` enforces the Master Gate via parent `get(/databases/$(database)/documents/orders/$(orderId))`.
- Timestamps (`createdAt`, `updatedAt`, `issuedAt`) are strictly bound to `request.time`.
- All arrays (`requiredDocs`) are bounded to `<= 10` elements with first-element string checks.
- No API keys, Bale bot tokens, or ZarinPal merchant IDs are ever stored in Firestore.

## 2. Dirty Dozen Attack Payloads (must return PERMISSION_DENIED)
1. Unauthenticated read on `/customers/cust_1` (PII leak).
2. Unauthenticated list on `/orders` (blanket scrape).
3. Spoofed admin email (`gamearia053@gmail.com` with `email_verified: false`) writing `/services/s1`.
4. Shadow field injection on `/orders/o1` create (`isAdmin: true`).
5. Owner spoofing on `/orders/o1` create (`ownerId: "victim_uid"`).
6. Payment state spoofing by non-admin on `/orders/o1` create (`paymentStatus: "paid"`).
7. Terminal state bypass updating a `completed` order as non-admin.
8. Oversized path ID (`"a".repeat(200)`) on `/orders/{id}`.
9. Forged timestamp (`createdAt: "2020-01-01T00:00:00Z"`) on `/orders/o1`.
10. Unbounded array (`requiredDocs` with 15 entries) on `/services/s1`.
11. Cross-user document upload into `/orders/victim_order/documents/d1`.
12. Enumeration list query on `/publicOrders`.
