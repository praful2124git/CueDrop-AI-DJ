# CueDrop Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Ten-Profile Cap**: `/system/profileRegistry.profileCount` MUST stay between `0` and `10`. Creating `/users/{userId}` MUST atomically increment `profileCount` by `1` in the same batch/transaction (`getAfter`/`existsAfter`), and cannot succeed if `profileCount + 1 > 10`.
2. **Owner-Only Profile Isolation**: A user can only `get`, `create`, `update`, or `delete` their own `/users/{userId}` document (`request.auth.uid == userId` and `email_verified == true`). Blanket `list` on `/users` and `/system` is forbidden.
3. **Master Gate Ownership**: Playlists (`/users/{userId}/playlists/{playlistId}`) and custom crates (`/users/{userId}/crates/{crateId}`) require the parent `/users/{userId}` document to exist (`exists(...)`), `ownerId == request.auth.uid == userId`, and `list` rules explicitly check `resource.data.ownerId == request.auth.uid`.
4. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation (`incoming().field == existing().field`). `createdAt` and `updatedAt` MUST match `request.time`.
5. **Strict Schema & Bounds**: Unknown/ghost fields are blocked via `hasOnly(...)`; all string lengths (`displayName <= 40`, `bio <= 180`, `name <= 60`, `description <= 160`, `avatarUrl <= 120000`, `coverImage <= 120000`) and array sizes (`tracks <= 50`) are enforced.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return `PERMISSION_DENIED`)
1. **Unauthenticated Profile Read**: Unauthenticated client runs `getDoc(/users/userA)` -> DENIED.
2. **Unverified Email Token**: Authenticated user with `email_verified: false` tries to create `/users/userA` -> DENIED.
3. **11th Profile Bypass**: With `profileRegistry.profileCount == 10`, new user `user11` tries atomic batch create of `/users/user11` + `profileCount: 11` -> DENIED.
4. **Orphan User Bypass (Skip Counter)**: New user `user2` creates `/users/user2` without incrementing `/system/profileRegistry` -> DENIED (`getAfter` fails).
5. **Counter Sabotage**: Attacker increments `/system/profileRegistry` to `10` without creating `/users/{attackerUid}` -> DENIED (`existsAfter` fails).
6. **Cross-User Profile Read/Write**: `userA` attempts `getDoc(/users/userB)` or `updateDoc(/users/userB, ...)` -> DENIED.
7. **Shadow Ghost Field Injection**: `userA` creates `/users/userA` with extra field `isAdmin: true` -> DENIED (`hasOnly` fails).
8. **Playlist Owner Spoofing**: `userA` creates `/users/userA/playlists/p1` with `ownerId: "userB"` -> DENIED.
9. **Client Timestamp Forgery**: `userA` creates `/users/userA/playlists/p1` with client `Date.now()` instead of `request.time` -> DENIED.
10. **Immutable Field Mutation**: `userA` updates playlist trying to overwrite `createdAt` or `ownerId` -> DENIED (`affectedKeys().hasOnly(...)` & equality check fail).
11. **Oversized Array / String Poisoning**: `userA` submits playlist with `tracks.length == 51` or `name.length == 200` or `playlistId` containing `/` / 500 chars -> DENIED.
12. **Blanket Collection Listing**: `userA` attempts `getDocs(collection(db, "users"))` or `getDocs(collection(db, "users/userB/playlists"))` -> DENIED.
