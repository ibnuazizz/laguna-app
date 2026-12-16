# Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched paths in Firestore reject all reads and writes.
2. **Admin-Only Mutations on Ads & Settings**: Only verified admins (`request.auth.token.email_verified == true` AND either bootstrapped owner `data.routelink@gmail.com` or an existing document in `/admins/{uid}`) may create, update, or delete documents in `/ads/{adId}` or `/ad_settings/{settingId}`.
3. **Scoped Public Ad Reads**: Public visitors may only read `/ads/{adId}` documents where `resource.data.active == true`, and may only read the single public settings document `/ad_settings/laguna`. Draft/inactive ads are visible only to admins.
4. **Immutable Append-Only Player History**: Anyone playing the arcade may create a strictly validated `/player_history/{entryId}` entry (with server timestamp `request.time`, strict allowed keys, and tight size limits), but **only verified admins** can read (`get`/`list`) or delete player history entries, preventing visitors from scraping player data. Updates to history logs are always denied.
5. **No Privilege Escalation**: Non-admins can never create, update, or delete `/admins/{uid}` documents.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Authenticated user with `email: "data.routelink@gmail.com"` and `email_verified: false` tries to create `/ads/ad_1`.
2. **Non-Admin Ad Creation**: Verified non-admin user tries to create `/ads/ad_1`.
3. **Shadow Field Injection on Ad Create**: Verified admin tries to create `/ads/ad_1` with an extra field `isAdminBypass: true`.
4. **Oversized Ad Image Array**: Verified admin tries to create `/ads/ad_1` with 7 items in `imageUrls` (exceeds max 6).
5. **Immutable Field Tampering on Ad Update**: Verified admin tries to change `createdAt` or `createdByUid` when updating `/ads/ad_1`.
6. **Client Timestamp Forgery**: Verified admin creates `/ads/ad_1` with a client-provided `createdAt` instead of `request.time`.
7. **ID Poisoning**: Creating `/ads/invalid id with spaces!` or a 200-character document ID.
8. **Public Scraping of Inactive Ad**: Unauthenticated user calls `get` or `list` on an `/ads/{adId}` with `active: false`.
9. **Public Scraping of Player History**: Unauthenticated or non-admin user calls `list` or `get` on `/player_history`.
10. **Player History Shadow Field / Resource Poisoning**: Visitor creates `/player_history/entry_1` with a 500-character `playerName` or extra field `role: "admin"`.
11. **Player History Tampering**: Any user (even admin) tries to `update` an existing `/player_history/{entryId}` log.
12. **Self-Admin Escalation**: Verified non-admin tries to create `/admins/{theirUid}` with `role: "admin"`.
