import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { auth, googleProvider } from '../firebase';
import {
  createCloudCrate,
  createCloudPlaylist,
  deleteCloudCrate,
  deleteCloudPlaylist,
  deleteCloudProfile,
  fetchOrProvisionUserProfile,
  loadCloudCrates,
  loadCloudPlaylists,
  loadCloudRoomState,
  ProfileCapReachedError,
  sanitizeTrackForFirestore,
  saveCloudRoomState,
  updateCloudCrateTracks,
  updateCloudPlaylist,
  updateCloudProfile,
} from '../services/userCloudStore';
import type {
  CloudRoomState,
  RoomSettings,
  SavedPlaylist,
  TrackItem,
  UserCustomCrate,
  UserProfile,
} from '../types/dj';

const DEFAULT_AVATAR = '/src/assets/images/crate_bollywood_vinyl_1797463089691.jpg';

function makeSignedOutProfile(clientId: string): UserProfile {
  return {
    clientId,
    displayName: 'Selector DJ',
    bio: 'Sign in with Google to save your DJ identity, playlists, and crates across devices.',
    avatarUrl: DEFAULT_AVATAR,
    updatedAt: Date.now(),
    email: null,
    isAuthenticated: false,
  };
}

function formatCloudErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed?.error) {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Permission denied by cloud rules. Please sign in with a verified Google account.';
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily database quota exceeded. Please try again tomorrow.';
      }
      return parsed.error;
    }
  } catch {
    // Not a serialized FirestoreErrorInfo JSON string
  }
  return err.message || fallback;
}

export function useUserProfile(clientId: string) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudProfileCount, setCloudProfileCount] = useState<number | null>(null);

  const [profile, setProfile] = useState<UserProfile>(() =>
    makeSignedOutProfile(clientId)
  );
  const [playlists, setPlaylists] = useState<SavedPlaylist[]>([]);
  const [customCrates, setCustomCrates] = useState<UserCustomCrate[]>([]);
  const [cloudRoomState, setCloudRoomState] = useState<CloudRoomState | null>(null);
  const [roomStateReady, setRoomStateReady] = useState(false);

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;

      if (!user) {
        setFirebaseUser(null);
        setProfile(makeSignedOutProfile(clientId));
        setPlaylists([]);
        setCustomCrates([]);
        setCloudRoomState(null);
        setRoomStateReady(false);
        setCloudProfileCount(null);
        setAuthReady(true);
        return;
      }

      setIsAuthBusy(true);
      setAuthError(null);
      setRoomStateReady(false);
      try {
        const [
          { profile: cloudProfile, profileCount },
          cloudPlaylists,
          cloudCrates,
          loadedRoomState,
        ] = await Promise.all([
          fetchOrProvisionUserProfile(user),
          loadCloudPlaylists(user.uid).catch(() => [] as SavedPlaylist[]),
          loadCloudCrates(user.uid).catch(() => [] as UserCustomCrate[]),
          loadCloudRoomState(user.uid).catch(() => null),
        ]);

        if (!active) return;
        setFirebaseUser(user);
        setProfile(cloudProfile);
        setCloudProfileCount(profileCount);
        setPlaylists(cloudPlaylists);
        setCustomCrates(cloudCrates);
        setCloudRoomState(loadedRoomState);
        setRoomStateReady(true);
      } catch (err) {
        if (!active) return;
        if (err instanceof ProfileCapReachedError) {
          setAuthError(err.message);
          await signOut(auth).catch(() => {});
        } else {
          setAuthError(
            formatCloudErrorMessage(
              err,
              'Could not load your Google cloud profile.'
            )
          );
        }
        setFirebaseUser(null);
        setProfile(makeSignedOutProfile(clientId));
        setPlaylists([]);
        setCustomCrates([]);
        setCloudRoomState(null);
        setRoomStateReady(false);
      } finally {
        if (active) {
          setIsAuthBusy(false);
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [clientId]);

  const signInWithGoogle = useCallback(async () => {
    setIsAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        await signOut(auth).catch(() => {});
        const msg = 'Please use a verified Google account to access CueDrop.';
        setAuthError(msg);
        return { ok: false as const, error: msg };
      }
      return { ok: true as const };
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      let msg = 'Google sign-in could not be completed.';
      if (code === 'auth/popup-closed-by-user') {
        msg = 'Google sign-in was cancelled.';
      } else if (code === 'auth/popup-blocked') {
        msg = 'Sign-in popup was blocked by your browser. Please allow popups for this site.';
      } else if (code === 'auth/unauthorized-domain') {
        msg = 'This domain is not authorized for Google Sign-In in Firebase Auth.';
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      }
      setAuthError(msg);
      return { ok: false as const, error: msg };
    } finally {
      setIsAuthBusy(false);
    }
  }, []);

  const signOutAccount = useCallback(async () => {
    setIsAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setFirebaseUser(null);
      setProfile(makeSignedOutProfile(clientId));
      setPlaylists([]);
      setCustomCrates([]);
      setCloudRoomState(null);
      setRoomStateReady(false);
      setCloudProfileCount(null);
    } finally {
      setIsAuthBusy(false);
    }
  }, [clientId]);

  const deleteAccount = useCallback(async () => {
    if (!firebaseUser) {
      return { ok: false as const, error: 'Sign in first.' };
    }
    setIsAuthBusy(true);
    setAuthError(null);
    try {
      await deleteCloudProfile(firebaseUser.uid);
      await signOut(auth);
      setFirebaseUser(null);
      setProfile(makeSignedOutProfile(clientId));
      setPlaylists([]);
      setCustomCrates([]);
      setCloudRoomState(null);
      setRoomStateReady(false);
      setCloudProfileCount(null);
      return { ok: true as const };
    } catch (err) {
      const msg = formatCloudErrorMessage(err, 'Could not remove cloud profile.');
      setAuthError(msg);
      return { ok: false as const, error: msg };
    } finally {
      setIsAuthBusy(false);
    }
  }, [clientId, firebaseUser]);

  const saveProfile = useCallback(
    async (updates: { displayName: string; bio: string; avatarUrl: string }) => {
      if (!firebaseUser) {
        return {
          ok: false as const,
          error: 'Sign in with Google first to save your profile.',
        };
      }
      setIsSavingProfile(true);
      try {
        const updated = await updateCloudProfile(
          firebaseUser.uid,
          firebaseUser.email,
          profile.roomCode,
          updates
        );
        setProfile(updated);
        return { ok: true as const, profile: updated };
      } catch (err) {
        return {
          ok: false as const,
          error: formatCloudErrorMessage(err, 'Failed to save profile'),
        };
      } finally {
        setIsSavingProfile(false);
      }
    },
    [firebaseUser, profile.roomCode]
  );

  const persistRoomState = useCallback(
    async (input: {
      settings: RoomSettings;
      queue: TrackItem[];
      deckAPlaylist: TrackItem[];
      deckBPlaylist: TrackItem[];
    }) => {
      if (!firebaseUser || !profile.roomCode || !/^\d{4}$/.test(profile.roomCode)) {
        return false;
      }
      try {
        await saveCloudRoomState(firebaseUser.uid, profile.roomCode, input);
        return true;
      } catch {
        return false;
      }
    },
    [firebaseUser, profile.roomCode]
  );

  const savePlaylist = useCallback(
    async (name: string, description: string, tracks: TrackItem[]) => {
      if (!firebaseUser) {
        return {
          ok: false as const,
          error: 'Sign in with Google first to save playlists across devices.',
        };
      }
      setIsSavingPlaylist(true);
      try {
        const created = await createCloudPlaylist(
          firebaseUser.uid,
          name,
          description,
          tracks
        );
        setPlaylists((prev) => [created, ...prev]);
        return { ok: true as const, playlist: created };
      } catch (err) {
        return {
          ok: false as const,
          error: formatCloudErrorMessage(err, 'Failed to save playlist'),
        };
      } finally {
        setIsSavingPlaylist(false);
      }
    },
    [firebaseUser]
  );

  const renamePlaylist = useCallback(
    async (playlistId: string, name: string, description?: string) => {
      if (!firebaseUser) {
        return { ok: false as const, error: 'Sign in with Google first.' };
      }
      try {
        const updated = await updateCloudPlaylist(
          firebaseUser.uid,
          playlistId,
          name,
          description
        );
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId
              ? {
                  ...p,
                  name: updated.name,
                  description:
                    updated.description !== undefined
                      ? updated.description
                      : p.description,
                  updatedAt: updated.updatedAt,
                }
              : p
          )
        );
        return { ok: true as const };
      } catch (err) {
        return {
          ok: false as const,
          error: formatCloudErrorMessage(err, 'Failed to update playlist'),
        };
      }
    },
    [firebaseUser]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      if (!firebaseUser) return false;
      try {
        await deleteCloudPlaylist(firebaseUser.uid, playlistId);
        setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        return true;
      } catch {
        return false;
      }
    },
    [firebaseUser]
  );

  const createCustomCrate = useCallback(
    async (input: {
      name: string;
      coverImage: string;
      track?: Partial<TrackItem>;
    }) => {
      if (!firebaseUser) {
        return {
          ok: false as const,
          error: 'Sign in with Google first to save crates to your cloud profile.',
        };
      }
      try {
        const created = await createCloudCrate(firebaseUser.uid, input);
        setCustomCrates((prev) => [...prev, created]);
        return { ok: true as const, crate: created };
      } catch (err) {
        return {
          ok: false as const,
          error: formatCloudErrorMessage(err, 'Failed to create crate'),
        };
      }
    },
    [firebaseUser]
  );

  const addTrackToCustomCrate = useCallback(
    async (crateId: string, track: Partial<TrackItem>) => {
      if (!firebaseUser) {
        return {
          ok: false as const,
          error: 'Sign in with Google first to save tracks to your cloud crate.',
        };
      }
      const existingCrate = customCrates.find((c) => c.id === crateId);
      if (!existingCrate) {
        return { ok: false as const, error: 'Custom crate not found.' };
      }
      const sanitized = sanitizeTrackForFirestore(track, existingCrate.tracks.length, crateId);
      if (!sanitized) {
        return { ok: false as const, error: 'Valid YouTube track is required.' };
      }
      const existingIdx = existingCrate.tracks.findIndex(
        (t) => t.youtubeId === sanitized.youtubeId
      );
      const nextTracks =
        existingIdx > -1
          ? existingCrate.tracks.map((t, i) => (i === existingIdx ? sanitized : t))
          : [...existingCrate.tracks, sanitized];

      try {
        const persistedTracks = await updateCloudCrateTracks(
          firebaseUser.uid,
          crateId,
          nextTracks
        );
        const updatedCrate: UserCustomCrate = {
          ...existingCrate,
          tracks: persistedTracks,
          updatedAt: Date.now(),
        };
        setCustomCrates((prev) =>
          prev.map((c) => (c.id === crateId ? updatedCrate : c))
        );
        return { ok: true as const, crate: updatedCrate };
      } catch (err) {
        return {
          ok: false as const,
          error: formatCloudErrorMessage(err, 'Failed to update crate'),
        };
      }
    },
    [customCrates, firebaseUser]
  );

  const deleteCustomCrate = useCallback(
    async (crateId: string) => {
      if (!firebaseUser) return false;
      try {
        await deleteCloudCrate(firebaseUser.uid, crateId);
        setCustomCrates((prev) => prev.filter((c) => c.id !== crateId));
        return true;
      } catch {
        return false;
      }
    },
    [firebaseUser]
  );

  const deleteTrackFromCustomCrate = useCallback(
    async (crateId: string, trackId: string) => {
      if (!firebaseUser) return false;
      const existingCrate = customCrates.find((c) => c.id === crateId);
      if (!existingCrate) return false;
      const nextTracks = existingCrate.tracks.filter((t) => t.id !== trackId);
      try {
        const persistedTracks = await updateCloudCrateTracks(
          firebaseUser.uid,
          crateId,
          nextTracks
        );
        const updatedCrate: UserCustomCrate = {
          ...existingCrate,
          tracks: persistedTracks,
          updatedAt: Date.now(),
        };
        setCustomCrates((prev) =>
          prev.map((c) => (c.id === crateId ? updatedCrate : c))
        );
        return true;
      } catch {
        return false;
      }
    },
    [customCrates, firebaseUser]
  );

  return {
    authReady,
    isAuthenticated: Boolean(firebaseUser),
    isAuthBusy,
    authError,
    userEmail: firebaseUser?.email ?? null,
    cloudProfileCount,
    profile,
    playlists,
    customCrates,
    cloudRoomState,
    roomStateReady,
    isSavingProfile,
    isSavingPlaylist,
    signInWithGoogle,
    signOutAccount,
    deleteAccount,
    clearAuthError: () => setAuthError(null),
    saveProfile,
    persistRoomState,
    savePlaylist,
    renamePlaylist,
    deletePlaylist,
    createCustomCrate,
    addTrackToCustomCrate,
    deleteCustomCrate,
    deleteTrackFromCustomCrate,
  };
}
