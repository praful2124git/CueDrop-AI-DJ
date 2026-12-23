import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ytThumb } from '../data/curatedCrates';
import {
  db,
  handleFirestoreError,
  MAX_CLOUD_PROFILES,
  OperationType,
} from '../firebase';
import type {
  CloudRoomState,
  GenreId,
  RoomSettings,
  SavedPlaylist,
  TrackItem,
  UserCustomCrate,
  UserProfile,
} from '../types/dj';
import { extractYouTubeIdClient } from '../utils/time';

const DEFAULT_AVATAR = '/src/assets/images/crate_bollywood_vinyl_1797463089691.jpg';
const DEFAULT_BIO = 'Spinning peak hooks and party anthems on CueDrop.';

export class ProfileCapReachedError extends Error {
  constructor() {
    super(
      `CueDrop currently supports up to ${MAX_CLOUD_PROFILES} cloud profiles, and all ${MAX_CLOUD_PROFILES} slots are currently full.`
    );
    this.name = 'ProfileCapReachedError';
  }
}

function toMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val) {
    const fn = (val as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') return fn.call(val);
  }
  return Date.now();
}

export function sanitizeTrackForFirestore(
  raw: Partial<TrackItem>,
  idx: number,
  fallbackGenre: string = 'custom'
): TrackItem | null {
  const rawYt = String(raw.youtubeId ?? '').trim();
  const ytId = extractYouTubeIdClient(rawYt) || rawYt.slice(0, 32);
  if (!ytId) return null;

  const hookStart = Math.max(0, Math.floor(Number(raw.hookStartSec ?? 35)));
  const hookEnd = Math.max(
    hookStart + 10,
    Math.floor(Number(raw.hookEndSec ?? hookStart + 45))
  );
  const duration = Math.max(
    hookEnd + 10,
    Math.floor(Number(raw.durationSec ?? 220))
  );
  const cleanTitle =
    String(raw.title || `Track ${ytId}`)
      .trim()
      .slice(0, 120) || `Track ${ytId}`;

  return {
    id:
      String(raw.id || `tr-${Date.now()}-${idx}`)
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 64) || `tr-${Date.now()}-${idx}`,
    youtubeId: ytId.slice(0, 32),
    title: cleanTitle,
    artist: String(raw.artist || 'Party Track').trim().slice(0, 80) || 'Party Track',
    genre: ((String(raw.genre || fallbackGenre).slice(0, 64) ||
      fallbackGenre) as GenreId),
    hookStartSec: hookStart,
    hookEndSec: hookEnd,
    durationSec: duration,
    bpm: Number.isFinite(Number(raw.bpm)) ? Math.round(Number(raw.bpm)) : 120,
    thumbnailUrl:
      String(raw.thumbnailUrl || ytThumb(ytId)).slice(0, 300) || ytThumb(ytId),
    addedBy: String(raw.addedBy || 'Host').trim().slice(0, 40) || 'Host',
    addedAt: Number.isFinite(Number(raw.addedAt))
      ? Number(raw.addedAt)
      : Date.now(),
    votes: 0,
    voterIds: [],
    isCustom: Boolean(raw.isCustom),
  };
}

function clampAvatar(url: string | null | undefined): string {
  const clean = String(url ?? '').trim();
  if (!clean) return DEFAULT_AVATAR;
  if (clean.length > 120000) return DEFAULT_AVATAR;
  return clean;
}

export async function getCloudProfileCount(): Promise<number | null> {
  const path = 'system/profileRegistry';
  try {
    const snap = await getDoc(doc(db, 'system', 'profileRegistry'));
    if (!snap.exists()) return 0;
    return Number(snap.data().profileCount ?? 0);
  } catch {
    return null;
  }
}

const ROOM_CODE_REGEX = /^[0-9]{4}$/;

function generateCandidateRoomCodes(uid: string): string[] {
  // Primary deterministic 4-digit code derived from UID (1000-9999)
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const primary = String(1000 + (Math.abs(hash) % 9000));
  const candidates: string[] = [primary];
  const seen = new Set<string>(candidates);
  while (candidates.length < 6) {
    const next = String(1000 + Math.floor(Math.random() * 9000));
    if (!seen.has(next)) {
      seen.add(next);
      candidates.push(next);
    }
  }
  return candidates;
}

async function assignPermanentRoomCodeForExistingUser(
  uid: string
): Promise<string> {
  const userRef = doc(db, 'users', uid);
  const candidates = generateCandidateRoomCodes(uid);

  return runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('Profile document not found.');
    }
    const existingCode = String(userSnap.data().roomCode ?? '');
    if (ROOM_CODE_REGEX.test(existingCode)) {
      return existingCode;
    }

    const candidateRefs = candidates.map((code) => ({
      code,
      ref: doc(db, 'roomCodes', code),
    }));
    const candidateSnaps = await Promise.all(
      candidateRefs.map((entry) => tx.get(entry.ref))
    );

    const availableIdx = candidateSnaps.findIndex((s) => !s.exists());
    if (availableIdx === -1) {
      throw new Error('Could not reserve a unique room code. Please try again.');
    }

    const chosen = candidateRefs[availableIdx];
    tx.set(chosen.ref, {
      roomCode: chosen.code,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });
    tx.update(userRef, {
      roomCode: chosen.code,
      updatedAt: serverTimestamp(),
    });

    return chosen.code;
  });
}

export async function fetchOrProvisionUserProfile(
  user: User
): Promise<{ profile: UserProfile; profileCount: number }> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const registryRef = doc(db, 'system', 'profileRegistry');

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data();
      let roomCode = String(data.roomCode ?? '');
      if (!ROOM_CODE_REGEX.test(roomCode)) {
        roomCode = await assignPermanentRoomCodeForExistingUser(uid);
      }
      const count = (await getCloudProfileCount()) ?? 1;
      return {
        profile: {
          clientId: uid,
          displayName:
            String(data.displayName || user.displayName || 'Selector DJ').slice(
              0,
              40
            ) || 'Selector DJ',
          bio: String(data.bio ?? '').slice(0, 180),
          avatarUrl: clampAvatar(String(data.avatarUrl ?? '')),
          roomCode,
          updatedAt: toMillis(data.updatedAt),
          email: user.email,
          isAuthenticated: true,
        },
        profileCount: count,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const initialName =
    String(user.displayName || user.email?.split('@')[0] || 'Selector DJ')
      .trim()
      .slice(0, 40) || 'Selector DJ';
  const initialAvatar = clampAvatar(user.photoURL);
  const candidates = generateCandidateRoomCodes(uid);

  try {
    const txResult = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      const regSnap = await tx.get(registryRef);
      const candidateRefs = candidates.map((code) => ({
        code,
        ref: doc(db, 'roomCodes', code),
      }));
      const candidateSnaps = await Promise.all(
        candidateRefs.map((entry) => tx.get(entry.ref))
      );

      const currentCount = regSnap.exists()
        ? Number(regSnap.data().profileCount ?? 0)
        : 0;

      if (snap.exists()) {
        const existingCode = String(snap.data().roomCode ?? '');
        return {
          count: currentCount,
          roomCode: ROOM_CODE_REGEX.test(existingCode) ? existingCode : '',
        };
      }

      if (currentCount >= MAX_CLOUD_PROFILES) {
        throw new ProfileCapReachedError();
      }

      const availableIdx = candidateSnaps.findIndex((s) => !s.exists());
      if (availableIdx === -1) {
        throw new Error('Could not assign a unique room code. Please retry sign-in.');
      }
      const chosen = candidateRefs[availableIdx];

      const nextCount = currentCount + 1;
      if (!regSnap.exists()) {
        tx.set(registryRef, {
          profileCount: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(registryRef, {
          profileCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(chosen.ref, {
        roomCode: chosen.code,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });

      tx.set(userRef, {
        uid,
        displayName: initialName,
        bio: DEFAULT_BIO,
        avatarUrl: initialAvatar,
        roomCode: chosen.code,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { count: nextCount, roomCode: chosen.code };
    });

    const finalRoomCode = ROOM_CODE_REGEX.test(txResult.roomCode)
      ? txResult.roomCode
      : await assignPermanentRoomCodeForExistingUser(uid);

    return {
      profile: {
        clientId: uid,
        displayName: initialName,
        bio: DEFAULT_BIO,
        avatarUrl: initialAvatar,
        roomCode: finalRoomCode,
        updatedAt: Date.now(),
        email: user.email,
        isAuthenticated: true,
      },
      profileCount: txResult.count,
    };
  } catch (err) {
    if (err instanceof ProfileCapReachedError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function updateCloudProfile(
  uid: string,
  email: string | null,
  roomCode: string | undefined,
  updates: { displayName: string; bio: string; avatarUrl: string }
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const displayName = updates.displayName.trim().slice(0, 40);
  if (!displayName) {
    throw new Error('Display name is required.');
  }
  const bio = updates.bio.trim().slice(0, 180);
  const avatarUrl = updates.avatarUrl.trim();
  if (avatarUrl.length > 120000) {
    throw new Error('Avatar image must be under 110KB.');
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName,
      bio,
      avatarUrl,
      updatedAt: serverTimestamp(),
    });
    return {
      clientId: uid,
      displayName,
      bio,
      avatarUrl,
      roomCode,
      updatedAt: Date.now(),
      email,
      isAuthenticated: true,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudProfile(uid: string): Promise<void> {
  const playlistsPath = `users/${uid}/playlists`;
  const cratesPath = `users/${uid}/crates`;
  const roomStatePath = `users/${uid}/roomState/current`;
  const userPath = `users/${uid}`;

  try {
    const [pSnap, cSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, playlistsPath),
          where('ownerId', '==', uid),
          limit(50)
        )
      ),
      getDocs(
        query(collection(db, cratesPath), where('ownerId', '==', uid), limit(50))
      ),
    ]);

    const batch = writeBatch(db);
    pSnap.docs.forEach((d) => batch.delete(d.ref));
    cSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, roomStatePath));
    await batch.commit().catch(() => {
      // Ignore if roomState/current does not exist
    });

    const userRef = doc(db, 'users', uid);
    const registryRef = doc(db, 'system', 'profileRegistry');

    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) return;
      const regSnap = await tx.get(registryRef);
      const userRoomCode = String(userSnap.data().roomCode ?? '');
      const roomCodeRef = ROOM_CODE_REGEX.test(userRoomCode)
        ? doc(db, 'roomCodes', userRoomCode)
        : null;
      const roomCodeSnap = roomCodeRef ? await tx.get(roomCodeRef) : null;

      const currentCount = regSnap.exists()
        ? Number(regSnap.data().profileCount ?? 1)
        : 1;
      const nextCount = Math.max(0, currentCount - 1);
      if (regSnap.exists()) {
        tx.update(registryRef, {
          profileCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      }
      if (roomCodeRef && roomCodeSnap?.exists()) {
        tx.delete(roomCodeRef);
      }
      tx.delete(userRef);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, userPath);
  }
}

function sanitizeRoomSettings(raw: Partial<RoomSettings> | undefined): RoomSettings {
  const rawFade = Number(raw?.crossfadeSec ?? 5);
  const safeFade = Number.isFinite(rawFade)
    ? Math.max(1, Math.min(15, rawFade))
    : 5;
  const rawGenre = String(raw?.activeGenre ?? 'bollywood-punjabi')
    .trim()
    .slice(0, 64);
  return {
    hookOnlyMode: Boolean(raw?.hookOnlyMode ?? true),
    autoDjEnabled: Boolean(raw?.autoDjEnabled ?? true),
    crossfadeSec: safeFade,
    guestRequestsLocked: Boolean(raw?.guestRequestsLocked ?? false),
    activeGenre: (rawGenre || 'bollywood-punjabi') as GenreId,
  };
}

export async function loadCloudRoomState(
  uid: string
): Promise<CloudRoomState | null> {
  const path = `users/${uid}/roomState/current`;
  try {
    const snap = await getDoc(doc(db, path));
    if (!snap.exists()) return null;
    const data = snap.data();
    const code = String(data.roomCode ?? '');
    if (!ROOM_CODE_REGEX.test(code)) return null;
    return {
      ownerId: String(data.ownerId || uid),
      roomCode: code,
      settings: sanitizeRoomSettings(data.settings as Partial<RoomSettings>),
      queue: Array.isArray(data.queue) ? (data.queue as TrackItem[]) : [],
      deckAPlaylist: Array.isArray(data.deckAPlaylist)
        ? (data.deckAPlaylist as TrackItem[])
        : [],
      deckBPlaylist: Array.isArray(data.deckBPlaylist)
        ? (data.deckBPlaylist as TrackItem[])
        : [],
      updatedAt: toMillis(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCloudRoomState(
  uid: string,
  roomCode: string,
  input: {
    settings: RoomSettings;
    queue: TrackItem[];
    deckAPlaylist: TrackItem[];
    deckBPlaylist: TrackItem[];
  }
): Promise<void> {
  if (!ROOM_CODE_REGEX.test(roomCode)) return;
  const path = `users/${uid}/roomState/current`;
  const ref = doc(db, path);
  const cleanQueue = input.queue
    .slice(0, 50)
    .map((t, idx) => sanitizeTrackForFirestore(t, idx, 'custom'))
    .filter((t): t is TrackItem => t !== null);
  const cleanDeckA = input.deckAPlaylist
    .slice(0, 50)
    .map((t, idx) => sanitizeTrackForFirestore(t, idx, 'custom'))
    .filter((t): t is TrackItem => t !== null);
  const cleanDeckB = input.deckBPlaylist
    .slice(0, 50)
    .map((t, idx) => sanitizeTrackForFirestore(t, idx, 'custom'))
    .filter((t): t is TrackItem => t !== null);
  const cleanSettings = sanitizeRoomSettings(input.settings);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        settings: cleanSettings,
        queue: cleanQueue,
        deckAPlaylist: cleanDeckA,
        deckBPlaylist: cleanDeckB,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        roomCode,
        settings: cleanSettings,
        queue: cleanQueue,
        deckAPlaylist: cleanDeckA,
        deckBPlaylist: cleanDeckB,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadCloudPlaylists(uid: string): Promise<SavedPlaylist[]> {
  const path = `users/${uid}/playlists`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const items: SavedPlaylist[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        name: String(data.name || 'Saved Mix'),
        description: String(data.description ?? ''),
        tracks: Array.isArray(data.tracks) ? (data.tracks as TrackItem[]) : [],
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudPlaylist(
  uid: string,
  name: string,
  description: string,
  rawTracks: Partial<TrackItem>[]
): Promise<SavedPlaylist> {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName) throw new Error('Playlist name is required.');
  const cleanDesc = description.trim().slice(0, 160);

  const sanitizedTracks = rawTracks
    .slice(0, 50)
    .map((t, idx) => sanitizeTrackForFirestore(t, idx, 'custom'))
    .filter((t): t is TrackItem => t !== null);

  if (sanitizedTracks.length === 0) {
    throw new Error('Include at least one valid YouTube track.');
  }

  const playlistId = `plist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `users/${uid}/playlists/${playlistId}`;

  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      name: cleanName,
      description: cleanDesc,
      tracks: sanitizedTracks,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: playlistId,
      ownerId: uid,
      name: cleanName,
      description: cleanDesc,
      tracks: sanitizedTracks,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudPlaylist(
  uid: string,
  playlistId: string,
  name: string,
  description?: string
): Promise<{ name: string; description?: string; updatedAt: number }> {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName) throw new Error('Playlist name cannot be empty.');
  const path = `users/${uid}/playlists/${playlistId}`;

  const payload: Record<string, unknown> = {
    name: cleanName,
    updatedAt: serverTimestamp(),
  };
  let cleanDesc: string | undefined;
  if (description !== undefined) {
    cleanDesc = description.trim().slice(0, 160);
    payload.description = cleanDesc;
  }

  try {
    await updateDoc(doc(db, path), payload);
    return { name: cleanName, description: cleanDesc, updatedAt: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudPlaylist(
  uid: string,
  playlistId: string
): Promise<void> {
  const path = `users/${uid}/playlists/${playlistId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudCrates(uid: string): Promise<UserCustomCrate[]> {
  const path = `users/${uid}/crates`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const items: UserCustomCrate[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        name: String(data.name || 'Custom Crate'),
        coverImage: clampAvatar(String(data.coverImage ?? '')),
        tracks: Array.isArray(data.tracks) ? (data.tracks as TrackItem[]) : [],
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
    return items.sort((a, b) => a.createdAt - b.createdAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudCrate(
  uid: string,
  input: { name: string; coverImage: string; track?: Partial<TrackItem> }
): Promise<UserCustomCrate> {
  const cleanName = input.name.trim().slice(0, 60);
  if (!cleanName) throw new Error('Crate name is required.');

  const crateId = `ucrate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const initialTrack = input.track
    ? sanitizeTrackForFirestore(input.track, 0, crateId)
    : null;

  if (input.track && !initialTrack) {
    throw new Error('Valid YouTube track is required.');
  }

  const rawCover = input.coverImage.trim();
  if (rawCover.length > 120000) {
    throw new Error('Crate cover image must be under 110KB.');
  }

  const resolvedCover =
    rawCover ||
    initialTrack?.thumbnailUrl ||
    '/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png';
  const tracks = initialTrack ? [initialTrack] : [];
  const path = `users/${uid}/crates/${crateId}`;

  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      name: cleanName,
      coverImage: resolvedCover.slice(0, 120000),
      tracks,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: crateId,
      ownerId: uid,
      name: cleanName,
      coverImage: resolvedCover,
      tracks,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudCrateTracks(
  uid: string,
  crateId: string,
  tracks: TrackItem[]
): Promise<TrackItem[]> {
  const path = `users/${uid}/crates/${crateId}`;
  const cleanTracks = tracks
    .slice(0, 50)
    .map((t, idx) => sanitizeTrackForFirestore(t, idx, crateId))
    .filter((t): t is TrackItem => t !== null);

  try {
    await updateDoc(doc(db, path), {
      tracks: cleanTracks,
      updatedAt: serverTimestamp(),
    });
    return cleanTracks;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudCrate(
  uid: string,
  crateId: string
): Promise<void> {
  const path = `users/${uid}/crates/${crateId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
