import { useCallback, useEffect, useState } from 'react';
import type {
  SavedPlaylist,
  TrackItem,
  UserCustomCrate,
  UserProfile,
} from '../types/dj';

const PROFILE_CACHE_KEY = 'cuedrop_profile_cache';
const PLAYLISTS_CACHE_KEY = 'cuedrop_playlists_cache';
const CRATES_CACHE_PREFIX = 'cuedrop_custom_crates_';

const DEFAULT_AVATAR = '/src/assets/images/crate_bollywood_vinyl_1797463089691.jpg';

export function useUserProfile(clientId: string) {
  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const cached = localStorage.getItem(PROFILE_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as UserProfile;
        if (parsed && parsed.clientId === clientId) return parsed;
      }
    } catch {
      // Ignore cache error
    }
    return {
      clientId,
      displayName: 'Selector DJ',
      bio: 'Spinning peak hooks and party anthems on CueDrop.',
      avatarUrl: DEFAULT_AVATAR,
      updatedAt: Date.now(),
    };
  });

  const [playlists, setPlaylists] = useState<SavedPlaylist[]>(() => {
    try {
      const cached = localStorage.getItem(PLAYLISTS_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as SavedPlaylist[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore cache error
    }
    return [];
  });

  const [customCrates, setCustomCrates] = useState<UserCustomCrate[]>(() => {
    try {
      const cached = localStorage.getItem(`${CRATES_CACHE_PREFIX}${clientId}`);
      if (cached) {
        const parsed = JSON.parse(cached) as UserCustomCrate[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore cache error
    }
    return [];
  });

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/profiles/${encodeURIComponent(clientId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            profile?: UserProfile;
            playlists?: SavedPlaylist[];
            customCrates?: UserCustomCrate[];
          } | null
        ) => {
          if (cancelled || !data) return;
          if (data.profile) {
            setProfile(data.profile);
            localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(data.profile));
          }
          if (Array.isArray(data.playlists)) {
            setPlaylists(data.playlists);
            localStorage.setItem(PLAYLISTS_CACHE_KEY, JSON.stringify(data.playlists));
          }
          if (Array.isArray(data.customCrates)) {
            setCustomCrates(data.customCrates);
            localStorage.setItem(
              `${CRATES_CACHE_PREFIX}${clientId}`,
              JSON.stringify(data.customCrates)
            );
          }
        }
      )
      .catch(() => {
        // Keep cached state if offline
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const saveProfile = useCallback(
    async (updates: { displayName: string; bio: string; avatarUrl: string }) => {
      setIsSavingProfile(true);
      try {
        const res = await fetch(`/api/profiles/${encodeURIComponent(clientId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates),
        });
        const data = (await res.json()) as { profile?: UserProfile; error?: string };
        if (!res.ok || !data.profile) {
          throw new Error(data.error || 'Could not save profile');
        }
        setProfile(data.profile);
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(data.profile));
        return { ok: true as const, profile: data.profile };
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'Failed to save profile',
        };
      } finally {
        setIsSavingProfile(false);
      }
    },
    [clientId]
  );

  const savePlaylist = useCallback(
    async (name: string, description: string, tracks: TrackItem[]) => {
      setIsSavingPlaylist(true);
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/playlists`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description, tracks }),
          }
        );
        const data = (await res.json()) as {
          playlist?: SavedPlaylist;
          error?: string;
        };
        if (!res.ok || !data.playlist) {
          throw new Error(data.error || 'Could not save playlist');
        }
        setPlaylists((prev) => {
          const next = [data.playlist!, ...prev];
          localStorage.setItem(PLAYLISTS_CACHE_KEY, JSON.stringify(next));
          return next;
        });
        return { ok: true as const, playlist: data.playlist };
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'Failed to save playlist',
        };
      } finally {
        setIsSavingPlaylist(false);
      }
    },
    [clientId]
  );

  const renamePlaylist = useCallback(
    async (playlistId: string, name: string, description?: string) => {
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/playlists/${encodeURIComponent(playlistId)}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description }),
          }
        );
        const data = (await res.json()) as {
          playlist?: SavedPlaylist;
          error?: string;
        };
        if (!res.ok || !data.playlist) {
          throw new Error(data.error || 'Could not rename playlist');
        }
        setPlaylists((prev) => {
          const next = prev.map((p) =>
            p.id === playlistId ? data.playlist! : p
          );
          localStorage.setItem(PLAYLISTS_CACHE_KEY, JSON.stringify(next));
          return next;
        });
        return { ok: true as const };
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'Failed to update playlist',
        };
      }
    },
    [clientId]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/playlists/${encodeURIComponent(playlistId)}`,
          { method: 'DELETE' }
        );
        if (!res.ok) throw new Error('Could not delete playlist');
        setPlaylists((prev) => {
          const next = prev.filter((p) => p.id !== playlistId);
          localStorage.setItem(PLAYLISTS_CACHE_KEY, JSON.stringify(next));
          return next;
        });
        return true;
      } catch {
        return false;
      }
    },
    [clientId]
  );

  const createCustomCrate = useCallback(
    async (input: {
      name: string;
      coverImage: string;
      track?: Partial<TrackItem>;
    }) => {
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/crates`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          }
        );
        const data = (await res.json()) as {
          crate?: UserCustomCrate;
          error?: string;
        };
        if (!res.ok || !data.crate) {
          throw new Error(data.error || 'Could not create crate');
        }
        setCustomCrates((prev) => {
          const next = [...prev, data.crate!];
          localStorage.setItem(
            `${CRATES_CACHE_PREFIX}${clientId}`,
            JSON.stringify(next)
          );
          return next;
        });
        return { ok: true as const, crate: data.crate };
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'Failed to create crate',
        };
      }
    },
    [clientId]
  );

  const addTrackToCustomCrate = useCallback(
    async (crateId: string, track: Partial<TrackItem>) => {
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/crates/${encodeURIComponent(crateId)}/tracks`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ track }),
          }
        );
        const data = (await res.json()) as {
          crate?: UserCustomCrate;
          error?: string;
        };
        if (!res.ok || !data.crate) {
          throw new Error(data.error || 'Could not add track to crate');
        }
        setCustomCrates((prev) => {
          const next = prev.map((c) => (c.id === crateId ? data.crate! : c));
          localStorage.setItem(
            `${CRATES_CACHE_PREFIX}${clientId}`,
            JSON.stringify(next)
          );
          return next;
        });
        return { ok: true as const, crate: data.crate };
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'Failed to update crate',
        };
      }
    },
    [clientId]
  );

  const deleteCustomCrate = useCallback(
    async (crateId: string) => {
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/crates/${encodeURIComponent(crateId)}`,
          { method: 'DELETE' }
        );
        if (!res.ok) throw new Error('Could not delete crate');
        setCustomCrates((prev) => {
          const next = prev.filter((c) => c.id !== crateId);
          localStorage.setItem(
            `${CRATES_CACHE_PREFIX}${clientId}`,
            JSON.stringify(next)
          );
          return next;
        });
        return true;
      } catch {
        return false;
      }
    },
    [clientId]
  );

  const deleteTrackFromCustomCrate = useCallback(
    async (crateId: string, trackId: string) => {
      try {
        const res = await fetch(
          `/api/profiles/${encodeURIComponent(clientId)}/crates/${encodeURIComponent(crateId)}/tracks/${encodeURIComponent(trackId)}`,
          { method: 'DELETE' }
        );
        const data = (await res.json()) as { crate?: UserCustomCrate };
        if (!res.ok || !data.crate) throw new Error('Could not remove track');
        setCustomCrates((prev) => {
          const next = prev.map((c) => (c.id === crateId ? data.crate! : c));
          localStorage.setItem(
            `${CRATES_CACHE_PREFIX}${clientId}`,
            JSON.stringify(next)
          );
          return next;
        });
        return true;
      } catch {
        return false;
      }
    },
    [clientId]
  );

  return {
    profile,
    playlists,
    customCrates,
    isSavingProfile,
    isSavingPlaylist,
    saveProfile,
    savePlaylist,
    renamePlaylist,
    deletePlaylist,
    createCustomCrate,
    addTrackToCustomCrate,
    deleteCustomCrate,
    deleteTrackFromCustomCrate,
  };
}
