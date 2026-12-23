import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalogMixerBridge, type AutoDjSourceMode } from './components/AnalogMixerBridge';
import { AddHookModal } from './components/AddHookModal';
import { CuratedCratesPanel } from './components/CuratedCratesPanel';
import { DeckManagerView } from './components/DeckManagerView';
import { GuestMobileView } from './components/GuestMobileView';
import { GuestQueuePanel } from './components/GuestQueuePanel';
import { MobileConsoleView } from './components/MobileConsoleView';
import { PartyTVVisualizer } from './components/PartyTVVisualizer';
import { ProfilePlaylistsView } from './components/ProfilePlaylistsView';
import { TopBar, type ActiveTab, type ConsoleViewMode } from './components/TopBar';
import { VinylTurntable } from './components/VinylTurntable';
import { CURATED_CRATES } from './data/curatedCrates';
import { usePartyRoom } from './hooks/usePartyRoom';
import { useUserProfile } from './hooks/useUserProfile';
import { useYouTubeDeckEngine } from './hooks/useYouTubeDeckEngine';
import type { DeckId, GenreId, SavedPlaylist, TrackItem } from './types/dj';

const DECK_A_LIST_KEY = 'cuedrop_deck_a_playlist';
const DECK_B_LIST_KEY = 'cuedrop_deck_b_playlist';
const DELETED_TRACKS_KEY = 'cuedrop_deleted_tracks';
const DELETED_CRATES_KEY = 'cuedrop_deleted_crates';

function loadStoredStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((v): v is string => typeof v === 'string');
      }
    }
  } catch {
    // Ignore storage error
  }
  return [];
}

const REMOVED_TRACK_YOUTUBE_IDS = new Set(['GJMB6ihX_bs', 'vTIIMJ9IBhw']);

function loadStoredDeckList(key: string, fallbackCrateIndex: number): TrackItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as TrackItem[];
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (t) => t && !REMOVED_TRACK_YOUTUBE_IDS.has(t.youtubeId)
        );
        if (cleaned.length > 0) return cleaned;
      }
    }
  } catch {
    // Ignore storage error
  }
  const crate = CURATED_CRATES[fallbackCrateIndex] ?? CURATED_CRATES[0];
  return crate.tracks
    .filter((t) => !REMOVED_TRACK_YOUTUBE_IDS.has(t.youtubeId))
    .map((t, i) => ({
      ...t,
      id: `${key}-${t.id}-${i}`,
    }));
}

const MOBILE_BREAKPOINT_PX = 768;

function getViewportViewMode(): ConsoleViewMode {
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth < MOBILE_BREAKPOINT_PX ? 'mobile' : 'desktop';
}

export default function App() {
  const isGuestUrlMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'guest';
  }, []);

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    isGuestUrlMode ? 'guest-preview' : 'console'
  );
  const [viewMode, setViewMode] = useState<ConsoleViewMode>(() =>
    getViewportViewMode()
  );
  const lastAutoModeRef = useRef<ConsoleViewMode>(getViewportViewMode());

  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX - 1}px)`);
    const handleViewportChange = () => {
      const detected: ConsoleViewMode = mql.matches ? 'mobile' : 'desktop';
      if (detected !== lastAutoModeRef.current) {
        lastAutoModeRef.current = detected;
        setViewMode(detected);
        if (detected === 'mobile') {
          setActiveTab((prev) => (prev === 'profile' ? 'profile' : 'console'));
        }
      }
    };
    handleViewportChange();
    mql.addEventListener('change', handleViewportChange);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      mql.removeEventListener('change', handleViewportChange);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, []);

  const [focusedDeckManager, setFocusedDeckManager] = useState<'both' | DeckId>('both');
  const [tvOpen, setTvOpen] = useState(false);
  const [addHookOpen, setAddHookOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [deletedTrackIds, setDeletedTrackIds] = useState<string[]>(() =>
    loadStoredStringArray(DELETED_TRACKS_KEY)
  );
  const [deletedCrateIds, setDeletedCrateIds] = useState<string[]>(() =>
    loadStoredStringArray(DELETED_CRATES_KEY)
  );

  const [autoDjSource, setAutoDjSource] = useState<AutoDjSourceMode>('guest-queue');
  const [deckAPlaylist, setDeckAPlaylist] = useState<TrackItem[]>(() =>
    loadStoredDeckList(DECK_A_LIST_KEY, 0)
  );
  const [deckBPlaylist, setDeckBPlaylist] = useState<TrackItem[]>(() =>
    loadStoredDeckList(DECK_B_LIST_KEY, 2)
  );

  const deckAIndexRef = useRef(0);
  const deckBIndexRef = useRef(0);

  useEffect(() => {
    localStorage.setItem(DECK_A_LIST_KEY, JSON.stringify(deckAPlaylist));
  }, [deckAPlaylist]);

  useEffect(() => {
    localStorage.setItem(DECK_B_LIST_KEY, JSON.stringify(deckBPlaylist));
  }, [deckBPlaylist]);

  useEffect(() => {
    localStorage.setItem(DELETED_TRACKS_KEY, JSON.stringify(deletedTrackIds));
  }, [deletedTrackIds]);

  useEffect(() => {
    localStorage.setItem(DELETED_CRATES_KEY, JSON.stringify(deletedCrateIds));
  }, [deletedCrateIds]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const {
    clientId,
    room,
    isHost,
    isLoading,
    errorMsg,
    reactions,
    createFreshRoom,
    joinRoomCode,
    ensureProfileRoom,
    addTrackToQueue,
    voteTrack,
    addWeight,
    reorderQueue,
    removeTrack,
    promoteTrack,
    loadCrateToQueue,
    saveCustomTrack,
    removeCustomTrack,
    syncPlayback,
    updateSettings,
    sendReaction,
  } = usePartyRoom();

  const {
    isAuthenticated,
    isAuthBusy,
    authError,
    userEmail,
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
    saveProfile,
    persistRoomState,
    savePlaylist,
    renamePlaylist,
    deletePlaylist,
    createCustomCrate,
    addTrackToCustomCrate,
    deleteCustomCrate,
    deleteTrackFromCustomCrate,
  } = useUserProfile(clientId);

  const hydratedUidRef = useRef<string | null>(null);
  const lastSyncedSnapshotRef = useRef<string>('');

  // Automatically open the signed-in user's permanent unique room and hydrate saved deck lists once per login
  useEffect(() => {
    if (isGuestUrlMode) return;
    if (!isAuthenticated || !profile.roomCode || !roomStateReady) {
      if (!isAuthenticated) {
        hydratedUidRef.current = null;
        lastSyncedSnapshotRef.current = '';
      }
      return;
    }
    if (hydratedUidRef.current === profile.clientId) return;
    hydratedUidRef.current = profile.clientId;

    const cleanCloudDeckA = (cloudRoomState?.deckAPlaylist ?? []).filter(
      (t) => t && !REMOVED_TRACK_YOUTUBE_IDS.has(t.youtubeId)
    );
    const cleanCloudDeckB = (cloudRoomState?.deckBPlaylist ?? []).filter(
      (t) => t && !REMOVED_TRACK_YOUTUBE_IDS.has(t.youtubeId)
    );
    const cleanCloudQueue = (cloudRoomState?.queue ?? []).filter(
      (t) => t && !REMOVED_TRACK_YOUTUBE_IDS.has(t.youtubeId)
    );

    if (cleanCloudDeckA.length > 0) {
      deckAIndexRef.current = 0;
      setDeckAPlaylist(cleanCloudDeckA);
    }
    if (cleanCloudDeckB.length > 0) {
      deckBIndexRef.current = 0;
      setDeckBPlaylist(cleanCloudDeckB);
    }

    if (cloudRoomState) {
      const nextSnapshot = JSON.stringify({
        settings: cloudRoomState.settings,
        queue: cleanCloudQueue.map((t) => ({
          id: t.id,
          youtubeId: t.youtubeId,
          hookStartSec: t.hookStartSec,
          hookEndSec: t.hookEndSec,
        })),
        deckAPlaylist: (cleanCloudDeckA.length > 0 ? cleanCloudDeckA : deckAPlaylist).map(
          (t) => ({
            id: t.id,
            youtubeId: t.youtubeId,
            hookStartSec: t.hookStartSec,
            hookEndSec: t.hookEndSec,
          })
        ),
        deckBPlaylist: (cleanCloudDeckB.length > 0 ? cleanCloudDeckB : deckBPlaylist).map(
          (t) => ({
            id: t.id,
            youtubeId: t.youtubeId,
            hookStartSec: t.hookStartSec,
            hookEndSec: t.hookEndSec,
          })
        ),
      });
      lastSyncedSnapshotRef.current = nextSnapshot;
    } else {
      lastSyncedSnapshotRef.current = '';
    }

    void ensureProfileRoom(
      profile.roomCode,
      cloudRoomState
        ? {
            settings: cloudRoomState.settings,
            queue: cleanCloudQueue,
          }
        : undefined
    );
  }, [
    cloudRoomState,
    deckAPlaylist,
    deckBPlaylist,
    ensureProfileRoom,
    isAuthenticated,
    isGuestUrlMode,
    profile.clientId,
    profile.roomCode,
    roomStateReady,
  ]);

  // Debounce-sync room settings, queue, and deck playlists back to Firestore whenever they change
  useEffect(() => {
    if (isGuestUrlMode) return;
    if (
      !isAuthenticated ||
      !profile.roomCode ||
      !roomStateReady ||
      hydratedUidRef.current !== profile.clientId ||
      !room ||
      room.code !== profile.roomCode
    ) {
      return;
    }

    const snapshot = JSON.stringify({
      settings: room.settings,
      queue: room.queue.map((t) => ({
        id: t.id,
        youtubeId: t.youtubeId,
        hookStartSec: t.hookStartSec,
        hookEndSec: t.hookEndSec,
      })),
      deckAPlaylist: deckAPlaylist.map((t) => ({
        id: t.id,
        youtubeId: t.youtubeId,
        hookStartSec: t.hookStartSec,
        hookEndSec: t.hookEndSec,
      })),
      deckBPlaylist: deckBPlaylist.map((t) => ({
        id: t.id,
        youtubeId: t.youtubeId,
        hookStartSec: t.hookStartSec,
        hookEndSec: t.hookEndSec,
      })),
    });

    if (snapshot === lastSyncedSnapshotRef.current) return;

    const timer = setTimeout(() => {
      lastSyncedSnapshotRef.current = snapshot;
      void persistRoomState({
        settings: room.settings,
        queue: room.queue,
        deckAPlaylist,
        deckBPlaylist,
      });
    }, 1500);

    return () => clearTimeout(timer);
  }, [
    deckAPlaylist,
    deckBPlaylist,
    isAuthenticated,
    isGuestUrlMode,
    persistRoomState,
    profile.clientId,
    profile.roomCode,
    room,
    roomStateReady,
  ]);

  const handleDashboardSignIn = useCallback(async () => {
    const res = await signInWithGoogle();
    if (res.ok) {
      showToast('Signed in with Google');
    } else if (res.error) {
      showToast(res.error);
    }
    return res;
  }, [showToast, signInWithGoogle]);

  const handleDashboardSignOut = useCallback(async () => {
    await signOutAccount();
    showToast('Logged out of CueDrop');
  }, [showToast, signOutAccount]);

  const getNextForDeck = useCallback(
    (targetDeck: DeckId, excludeTrackId?: string): TrackItem | null => {
      if (autoDjSource === 'guest-queue') {
        const q = (room?.queue ?? []).filter((t) => t.id !== excludeTrackId);
        if (q.length > 0) return q[0];
      }

      const list = targetDeck === 'A' ? deckAPlaylist : deckBPlaylist;
      if (list.length > 0) {
        const idx =
          (targetDeck === 'A' ? deckAIndexRef.current : deckBIndexRef.current) %
          list.length;
        const candidate = list[idx];
        if (candidate && candidate.id !== excludeTrackId) return candidate;
        const alt = list.find((t) => t.id !== excludeTrackId);
        if (alt) return alt;
        return candidate ?? null;
      }

      const q = (room?.queue ?? []).filter((t) => t.id !== excludeTrackId);
      return q[0] ?? null;
    },
    [autoDjSource, deckAPlaylist, deckBPlaylist, room?.queue]
  );

  const handleTrackConsumed = useCallback(
    (targetDeck: DeckId, track: TrackItem) => {
      const cameFromQueue = (room?.queue ?? []).some((q) => q.id === track.id);
      if (cameFromQueue) return;
      if (targetDeck === 'A' && deckAPlaylist.length > 0) {
        deckAIndexRef.current = (deckAIndexRef.current + 1) % deckAPlaylist.length;
      } else if (targetDeck === 'B' && deckBPlaylist.length > 0) {
        deckBIndexRef.current = (deckBIndexRef.current + 1) % deckBPlaylist.length;
      }
    },
    [deckAPlaylist.length, deckBPlaylist.length, room?.queue]
  );

  const engineEnabled = Boolean(room && !isGuestUrlMode);

  const engine = useYouTubeDeckEngine({
    enabled: engineEnabled,
    initialTrack: deckAPlaylist[0] ?? room?.nowPlaying.track ?? null,
    queue: room?.queue ?? [],
    hookOnlyMode: room?.settings.hookOnlyMode ?? true,
    autoDjEnabled: room?.settings.autoDjEnabled ?? true,
    crossfadeSec: room?.settings.crossfadeSec ?? 5,
    getNextForDeck,
    onTrackConsumed: handleTrackConsumed,
    onSyncPlayback: syncPlayback,
    onToast: showToast,
  });

  const handleLoadCrate = useCallback(
    (genre: GenreId, tracks: TrackItem[]) => {
      if (!tracks.length) return;
      updateSettings({ activeGenre: genre });
      const [first, ...rest] = tracks;
      if (first) {
        loadCrateToQueue(rest, true);
        engine.loadAndPlayImmediately(first);
        showToast(`Loaded crate into rotation (${tracks.length} hooks)`);
      }
    },
    [engine, loadCrateToQueue, showToast, updateSettings]
  );

  const handleDeleteCrateTrack = useCallback(
    async (track: TrackItem, crateId: string) => {
      const isUserCrate = customCrates.some((c) => c.id === crateId);
      if (isUserCrate) {
        await deleteTrackFromCustomCrate(crateId, track.id);
        showToast(`Deleted "${track.title}" from crate`);
      } else if (crateId === 'custom') {
        removeCustomTrack(track.id);
        showToast(`Deleted "${track.title}"`);
      } else {
        setDeletedTrackIds((prev) =>
          prev.includes(track.id) ? prev : [...prev, track.id]
        );
        showToast(`Deleted "${track.title}" from crate`);
      }
    },
    [customCrates, deleteTrackFromCustomCrate, removeCustomTrack, showToast]
  );

  const handleDeleteCrate = useCallback(
    async (crateId: string) => {
      const userCrate = customCrates.find((c) => c.id === crateId);
      if (userCrate) {
        await deleteCustomCrate(crateId);
        showToast(`Deleted "${userCrate.name}" crate`);
      } else if (crateId === 'custom') {
        room?.customCrate.forEach((t) => removeCustomTrack(t.id));
        showToast('Cleared custom hooks');
      } else {
        setDeletedCrateIds((prev) =>
          prev.includes(crateId) ? prev : [...prev, crateId]
        );
        showToast('Crate deleted');
      }
    },
    [customCrates, deleteCustomCrate, removeCustomTrack, room?.customCrate, showToast]
  );

  const handleRestoreCrates = useCallback(() => {
    setDeletedTrackIds([]);
    setDeletedCrateIds([]);
    showToast('Restored default crates & hooks');
  }, [showToast]);

  const addTrackToDeck = useCallback((deckId: DeckId, track: TrackItem) => {
    const cloned = {
      ...track,
      id: `deck${deckId.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    };
    if (deckId === 'A') {
      setDeckAPlaylist((prev) => [...prev, cloned]);
    } else {
      setDeckBPlaylist((prev) => [...prev, cloned]);
    }
  }, []);

  const handleSendQueueTrackToDeck = useCallback(
    (deckId: DeckId, track: TrackItem) => {
      const cloned: TrackItem = {
        ...track,
        id: `deck${deckId.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      };
      if (deckId === 'A') {
        setDeckAPlaylist((prev) => {
          const idx = deckAIndexRef.current % Math.max(1, prev.length);
          const next = [...prev];
          next.splice(idx, 0, cloned);
          return next;
        });
      } else {
        setDeckBPlaylist((prev) => {
          const idx = deckBIndexRef.current % Math.max(1, prev.length);
          const next = [...prev];
          next.splice(idx, 0, cloned);
          return next;
        });
      }
      engine.cueDeck(deckId, cloned, false, true);
      removeTrack(track.id);
      showToast(`Sent "${track.title}" to Deck ${deckId}`);
    },
    [engine, removeTrack, showToast]
  );

  const removeTrackFromDeck = useCallback((deckId: DeckId, trackId: string) => {
    if (deckId === 'A') {
      setDeckAPlaylist((prev) => prev.filter((t) => t.id !== trackId));
    } else {
      setDeckBPlaylist((prev) => prev.filter((t) => t.id !== trackId));
    }
  }, []);

  const moveTrackInDeck = useCallback(
    (deckId: DeckId, index: number, direction: -1 | 1) => {
      const updater = (prev: TrackItem[]) => {
        const nextIdx = index + direction;
        if (nextIdx < 0 || nextIdx >= prev.length) return prev;
        const copy = [...prev];
        const [item] = copy.splice(index, 1);
        copy.splice(nextIdx, 0, item);
        return copy;
      };
      if (deckId === 'A') setDeckAPlaylist(updater);
      else setDeckBPlaylist(updater);
    },
    []
  );

  const updateDeckTrackHook = useCallback(
    (deckId: DeckId, trackId: string, hookStartSec: number, hookEndSec: number) => {
      const updater = (prev: TrackItem[]) =>
        prev.map((t) =>
          t.id === trackId ? { ...t, hookStartSec, hookEndSec } : t
        );
      if (deckId === 'A') setDeckAPlaylist(updater);
      else setDeckBPlaylist(updater);
    },
    []
  );

  const replaceDeckPlaylist = useCallback((deckId: DeckId, tracks: TrackItem[]) => {
    if (deckId === 'A') {
      deckAIndexRef.current = 0;
      setDeckAPlaylist(tracks);
    } else {
      deckBIndexRef.current = 0;
      setDeckBPlaylist(tracks);
    }
  }, []);

  const handleSaveDeckAsPlaylist = useCallback(
    async (deckId: DeckId, name: string) => {
      const tracks = deckId === 'A' ? deckAPlaylist : deckBPlaylist;
      const res = await savePlaylist(
        name,
        `Saved from Deck ${deckId} Studio`,
        tracks
      );
      if (res.ok) {
        showToast(`Saved "${name}" to your playlists`);
      } else {
        showToast(res.error || 'Could not save playlist');
      }
    },
    [deckAPlaylist, deckBPlaylist, savePlaylist, showToast]
  );

  const handleLoadSavedPlaylistToConsole = useCallback(
    (playlist: SavedPlaylist) => {
      if (!playlist.tracks.length) return;
      const [first, ...rest] = playlist.tracks;
      loadCrateToQueue(rest, true);
      if (first) {
        engine.loadAndPlayImmediately(first);
      }
      setActiveTab('console');
      showToast(`Loaded "${playlist.name}" to Console`);
    },
    [engine, loadCrateToQueue, showToast]
  );

  const handleAppendSavedPlaylistToQueue = useCallback(
    (playlist: SavedPlaylist) => {
      if (!playlist.tracks.length) return;
      loadCrateToQueue(playlist.tracks, false);
      showToast(`Appended ${playlist.tracks.length} tracks to queue`);
    },
    [loadCrateToQueue, showToast]
  );

  if (isLoading || !room) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4 text-[#FAF6EC] pt-safe pb-safe">
        <div className="liquid-glass-card flex flex-col items-center space-y-3 rounded-2xl border border-[#C87D4B]/32 px-10 py-8 text-center">
          <div className="inline-flex items-center gap-2.5">
            <img
              src="/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png"
              alt="CueDrop logo"
              className="h-20 w-20 object-contain mix-blend-lighten shrink-0"
            />
            <p className="font-display text-xl font-semibold leading-none tracking-tight">
              CueDrop
            </p>
          </div>
          <p className="text-sm text-[#B0947E]">Warming up the turntables...</p>
        </div>
      </div>
    );
  }

  // Dedicated Guest Phone Experience when opened with ?mode=guest
  if (isGuestUrlMode) {
    return (
      <div className="min-h-dvh px-3 py-4 sm:px-4 sm:py-6 text-[#FAF6EC] pt-safe pb-safe px-safe">
        <header className="mx-auto mb-6 flex max-w-2xl items-center justify-between border-b border-[#C87D4B]/20 pb-4">
          <div className="flex items-center gap-2">
            <img
              src="/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png"
              alt="CueDrop logo"
              className="h-11 w-11 object-contain mix-blend-lighten shrink-0"
            />
            <span className="font-display text-base font-semibold leading-none tracking-tight text-[#FAF6EC]">
              CueDrop
            </span>
          </div>
          <span className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/30 px-3 py-1 font-mono-tabular text-xs text-[#E6A972]">
            Guest Pass · {room.code}
          </span>
        </header>

        <GuestMobileView
          room={room}
          clientId={clientId}
          onVote={voteTrack}
          onSubmitRequest={(track) => {
            addTrackToQueue({ ...track, addedBy: profile.displayName }, false);
            showToast('Song request added to live queue.');
          }}
          onSendReaction={(label, sender) =>
            sendReaction(label, sender || profile.displayName)
          }
        />

        {(toast || errorMsg) && (
          <div className="liquid-glass-card fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#C87D4B]/60 px-4 py-2.5 text-xs font-medium text-[#FAF6EC]">
            {errorMsg || toast}
          </div>
        )}
      </div>
    );
  }

  const activeDeckRuntime =
    engine.activeDeck === 'A' ? engine.deckA : engine.deckB;

  const currentRotationTracks = [
    ...(activeDeckRuntime.track ? [activeDeckRuntime.track] : []),
    ...room.queue,
  ];

  const nextDeckA =
    deckAPlaylist[deckAIndexRef.current % Math.max(1, deckAPlaylist.length)] ?? null;
  const nextDeckB =
    deckBPlaylist[deckBIndexRef.current % Math.max(1, deckBPlaylist.length)] ?? null;

  const showDesktopConsole = viewMode === 'desktop' && activeTab === 'console';

  return (
    <div className="flex min-h-dvh flex-col text-[#FAF6EC]">
      <TopBar
        activeTab={activeTab}
        isTvOpen={tvOpen}
        viewMode={viewMode}
        profile={profile}
        isAuthenticated={isAuthenticated}
        isAuthBusy={isAuthBusy}
        onSelectTab={(tab) => {
          setActiveTab(tab);
        }}
        onToggleTvMode={setTvOpen}
        onChangeViewMode={(mode) => {
          setViewMode(mode);
          if (mode === 'mobile' && activeTab !== 'profile') {
            setActiveTab('console');
          }
        }}
        onSignIn={() => void handleDashboardSignIn()}
        onSignOut={() => void handleDashboardSignOut()}
      />

      <main className="mx-auto w-full max-w-[1440px] 2xl:max-w-[1680px] flex-1 px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6 px-safe">
        {/* Desktop Console View: Kept mounted in non-zero DOM so YouTube players never pause when switching tabs or Mobile Mode */}
        <div
          aria-hidden={!showDesktopConsole}
          className={
            showDesktopConsole
              ? 'space-y-4 sm:space-y-6'
              : 'pointer-events-none fixed bottom-0 right-0 z-0 h-[280px] w-[min(960px,100vw)] overflow-hidden opacity-[0.01]'
          }
        >
          {/* Hero Mixer Stage: Deck A — Analog Mixer Bridge — Deck B */}
          <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <VinylTurntable
                deckId="A"
                runtime={engine.deckA}
                isActiveDeck={engine.activeDeck === 'A'}
                hookOnlyMode={room.settings.hookOnlyMode}
                deckPlaylistCount={deckAPlaylist.length}
                nextInDeckPlaylist={nextDeckA}
                onTogglePlay={() => engine.togglePlayDeck('A')}
                onJumpToHook={() => engine.jumpToHook('A')}
                onSeek={(sec) => engine.seekDeck('A', sec)}
                onMixNext={engine.mixNow}
                onOpenDeckManager={(deckId) => {
                  setFocusedDeckManager(deckId);
                  setActiveTab('decks');
                }}
              />
            </div>

            <div className="lg:col-span-4">
              <AnalogMixerBridge
                activeDeck={engine.activeDeck}
                deckAVolume={engine.deckA.volume}
                deckBVolume={engine.deckB.volume}
                deckAPlaying={engine.deckA.isPlaying}
                deckBPlaying={engine.deckB.isPlaying}
                crossfader={engine.crossfader}
                masterVolume={engine.masterVolume}
                crossfadeSec={room.settings.crossfadeSec}
                hookOnlyMode={room.settings.hookOnlyMode}
                autoDjEnabled={room.settings.autoDjEnabled}
                autoDjSource={autoDjSource}
                isCrossfading={engine.isCrossfading}
                secondsUntilMix={engine.secondsUntilMix}
                onChangeCrossfader={engine.setCrossfader}
                onChangeMasterVolume={engine.setMasterVolume}
                onChangeCrossfadeSec={(sec) =>
                  updateSettings({ crossfadeSec: sec })
                }
                onToggleHookOnly={() =>
                  updateSettings({ hookOnlyMode: !room.settings.hookOnlyMode })
                }
                onToggleAutoDj={() =>
                  updateSettings({ autoDjEnabled: !room.settings.autoDjEnabled })
                }
                onChangeAutoDjSource={(src) => {
                  setAutoDjSource(src);
                  showToast(
                    src === 'deck-playlists'
                      ? 'Auto-DJ alternating Deck A & Deck B lists'
                      : 'Auto-DJ pulling from Live Guest Queue'
                  );
                }}
                onMixNow={engine.mixNow}
              />
            </div>

            <div className="lg:col-span-4">
              <VinylTurntable
                deckId="B"
                runtime={engine.deckB}
                isActiveDeck={engine.activeDeck === 'B'}
                hookOnlyMode={room.settings.hookOnlyMode}
                deckPlaylistCount={deckBPlaylist.length}
                nextInDeckPlaylist={nextDeckB}
                onTogglePlay={() => engine.togglePlayDeck('B')}
                onJumpToHook={() => engine.jumpToHook('B')}
                onSeek={(sec) => engine.seekDeck('B', sec)}
                onMixNext={engine.mixNow}
                onOpenDeckManager={(deckId) => {
                  setFocusedDeckManager(deckId);
                  setActiveTab('decks');
                }}
              />
            </div>
          </div>

          {/* Lower Split Dock: Curated Vinyl Crates + Live Guest Request Queue */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <CuratedCratesPanel
                activeGenre={room.settings.activeGenre}
                userCustomCrates={customCrates}
                deletedTrackIds={deletedTrackIds}
                deletedCrateIds={deletedCrateIds}
                onLoadCrate={handleLoadCrate}
                onQueueTrack={(track) => {
                  addTrackToQueue({ ...track, addedBy: profile.displayName }, false);
                  showToast(`Added "${track.title}" to queue`);
                }}
                onPlayTrackNow={(track) => {
                  engine.loadAndPlayImmediately(track);
                }}
                onOpenAddHook={() => setAddHookOpen(true)}
                onDeleteTrack={handleDeleteCrateTrack}
                onDeleteCrate={handleDeleteCrate}
                onRestoreCrates={handleRestoreCrates}
              />
            </div>

            <div className="lg:col-span-5">
              <GuestQueuePanel
                room={room}
                clientId={clientId}
                isHost={isHost}
                activeDeck={engine.activeDeck}
                permanentRoomCode={isAuthenticated ? profile.roomCode : undefined}
                onVote={voteTrack}
                onAddWeight={addWeight}
                onReorder={reorderQueue}
                onPromote={promoteTrack}
                onRemove={removeTrack}
                onPlayNow={(track, consumedId) => {
                  engine.loadAndPlayImmediately(track, consumedId);
                }}
                onSendToDeck={handleSendQueueTrackToDeck}
                onToggleLockRequests={() =>
                  updateSettings({
                    guestRequestsLocked: !room.settings.guestRequestsLocked,
                  })
                }
                onJoinRoom={(code) => {
                  joinRoomCode(code, 'host').then((ok) => {
                    if (ok) showToast(`Joined party room ${code.toUpperCase()}`);
                  });
                }}
                onReturnToMyRoom={() => {
                  if (!profile.roomCode) return;
                  void ensureProfileRoom(
                    profile.roomCode,
                    cloudRoomState
                      ? {
                          settings: cloudRoomState.settings,
                          queue: cloudRoomState.queue,
                        }
                      : undefined
                  ).then((ok) => {
                    if (ok) showToast(`Returned to your permanent Room ${profile.roomCode}`);
                  });
                }}
                onCreateRoom={() => {
                  createFreshRoom(room.settings.activeGenre).then(() =>
                    showToast('Created a new party room')
                  );
                }}
                onSaveQueueAsPlaylist={() => setActiveTab('profile')}
              />
            </div>
          </div>
        </div>

        {/* Clean & Simplified Mobile Mode View */}
        {viewMode === 'mobile' && activeTab !== 'profile' && (
          <MobileConsoleView
            room={room}
            clientId={clientId}
            activeDeck={engine.activeDeck}
            deckA={engine.deckA}
            deckB={engine.deckB}
            deckAPlaylist={deckAPlaylist}
            deckBPlaylist={deckBPlaylist}
            userCustomCrates={customCrates}
            secondsUntilMix={engine.secondsUntilMix}
            deletedTrackIds={deletedTrackIds}
            deletedCrateIds={deletedCrateIds}
            addedByName={profile.displayName}
            onTogglePlay={(deckId) => engine.togglePlayDeck(deckId)}
            onJumpToHook={(deckId) => engine.jumpToHook(deckId)}
            onMixNow={engine.mixNow}
            onToggleHookOnly={() =>
              updateSettings({ hookOnlyMode: !room.settings.hookOnlyMode })
            }
            onToggleAutoDj={() =>
              updateSettings({ autoDjEnabled: !room.settings.autoDjEnabled })
            }
            onChangeCrossfadeSec={(sec) => updateSettings({ crossfadeSec: sec })}
            onVoteTrack={voteTrack}
            onAddWeight={addWeight}
            onReorderQueue={reorderQueue}
            onRemoveQueueTrack={removeTrack}
            onAddTrackToQueue={(track) =>
              addTrackToQueue({ ...track, addedBy: profile.displayName }, false)
            }
            onPlayTrackNow={(track, consumedId) =>
              engine.loadAndPlayImmediately(track, consumedId)
            }
            onLoadCrate={handleLoadCrate}
            onDeleteCrateTrack={handleDeleteCrateTrack}
            onDeleteCrate={handleDeleteCrate}
            onRestoreCrates={handleRestoreCrates}
            onCueDeckTrack={(deckId, track, autoPlay) => {
              engine.cueDeck(deckId, track, Boolean(autoPlay));
              showToast(`Loaded "${track.title}" on Deck ${deckId}`);
            }}
            onSendQueueToDeck={handleSendQueueTrackToDeck}
            onRemoveDeckTrack={removeTrackFromDeck}
            onOpenAddHook={() => setAddHookOpen(true)}
            onToast={showToast}
            isAuthenticated={isAuthenticated}
            isAuthBusy={isAuthBusy}
            userEmail={userEmail}
            profileAvatarUrl={profile.avatarUrl}
            onOpenProfile={() => setActiveTab('profile')}
            onSignIn={() => void handleDashboardSignIn()}
            onSignOut={() => void handleDashboardSignOut()}
          />
        )}

        {/* Dedicated Separate View for Managing Deck A & Deck B Playlists */}
        {viewMode === 'desktop' && activeTab === 'decks' && (
          <DeckManagerView
            activeDeck={engine.activeDeck}
            focusedDeck={focusedDeckManager}
            onChangeFocusedDeck={setFocusedDeckManager}
            deckA={engine.deckA}
            deckB={engine.deckB}
            deckAPlaylist={deckAPlaylist}
            deckBPlaylist={deckBPlaylist}
            savedPlaylists={playlists}
            addedByName={profile.displayName}
            onTogglePlay={(deckId) => engine.togglePlayDeck(deckId)}
            onJumpToHook={(deckId) => engine.jumpToHook(deckId)}
            onCueTrack={(deckId, track, autoPlay) => {
              engine.cueDeck(deckId, track, Boolean(autoPlay));
              showToast(
                autoPlay
                  ? `Playing "${track.title}" on Deck ${deckId}`
                  : `Cued "${track.title}" to Deck ${deckId}`
              );
            }}
            onAddTrackToDeck={addTrackToDeck}
            onRemoveTrackFromDeck={removeTrackFromDeck}
            onMoveTrackInDeck={moveTrackInDeck}
            onUpdateDeckTrackHook={updateDeckTrackHook}
            onReplaceDeckPlaylist={replaceDeckPlaylist}
            onSaveDeckAsPlaylist={handleSaveDeckAsPlaylist}
            onToast={showToast}
          />
        )}

        {/* Dedicated Crates Browser Tab */}
        {viewMode === 'desktop' && activeTab === 'crates' && (
          <CuratedCratesPanel
            activeGenre={room.settings.activeGenre}
            userCustomCrates={customCrates}
            deletedTrackIds={deletedTrackIds}
            deletedCrateIds={deletedCrateIds}
            onLoadCrate={(genre, tracks) => {
              handleLoadCrate(genre, tracks);
              setActiveTab('console');
            }}
            onQueueTrack={(track) => {
              addTrackToQueue({ ...track, addedBy: profile.displayName }, false);
              showToast(`Added "${track.title}" to queue`);
            }}
            onPlayTrackNow={(track) => {
              engine.loadAndPlayImmediately(track);
            }}
            onOpenAddHook={() => setAddHookOpen(true)}
            onDeleteTrack={handleDeleteCrateTrack}
            onDeleteCrate={handleDeleteCrate}
            onRestoreCrates={handleRestoreCrates}
          />
        )}

        {/* Guest View Preview Tab */}
        {viewMode === 'desktop' && activeTab === 'guest-preview' && (
          <GuestMobileView
            room={room}
            clientId={clientId}
            onVote={voteTrack}
            onSubmitRequest={(track) => {
              addTrackToQueue({ ...track, addedBy: profile.displayName }, false);
              showToast('Request added to queue');
            }}
            onSendReaction={(label, sender) =>
              sendReaction(label, sender || profile.displayName)
            }
          />
        )}

        {/* User Profile & Saved Playlists View */}
        {activeTab === 'profile' && (
          <ProfilePlaylistsView
            sectionFocus="profile"
            isAuthenticated={isAuthenticated}
            isAuthBusy={isAuthBusy}
            authError={authError}
            userEmail={userEmail}
            cloudProfileCount={cloudProfileCount}
            profile={profile}
            playlists={playlists}
            customCrates={customCrates}
            currentRotationTracks={currentRotationTracks}
            isSavingProfile={isSavingProfile}
            isSavingPlaylist={isSavingPlaylist}
            onSignIn={handleDashboardSignIn}
            onSignOut={handleDashboardSignOut}
            onDeleteAccount={deleteAccount}
            onSaveProfile={saveProfile}
            onSavePlaylist={savePlaylist}
            onRenamePlaylist={renamePlaylist}
            onDeletePlaylist={deletePlaylist}
            onLoadPlaylistToConsole={handleLoadSavedPlaylistToConsole}
            onAppendPlaylistToQueue={handleAppendSavedPlaylistToQueue}
            onLoadCrateToConsole={(genre, tracks) => {
              handleLoadCrate(genre, tracks);
              setActiveTab('console');
            }}
            onDeleteCustomCrate={deleteCustomCrate}
            onToast={showToast}
          />
        )}
      </main>

      {/* Quiet Black & Gold Editorial Liquid Glass Footer */}
      <footer className="mt-6 sm:mt-10 border-t border-[#C87D4B]/20 bg-[#070605]/55 backdrop-blur-xl pb-safe px-safe">
        <div className="mx-auto flex max-w-[1440px] 2xl:max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:gap-4 sm:px-6 sm:py-5 text-xs text-[#B0947E]">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5">
              <img
                src="/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png"
                alt="CueDrop logo"
                className="h-9 w-9 object-contain mix-blend-lighten shrink-0"
              />
              <span className="font-display text-xs font-semibold leading-none tracking-tight text-[#FAF6EC]">
                CueDrop
              </span>
            </div>
            <span aria-hidden="true">·</span>
            <span>Automated Vinyl &amp; Hook Console</span>
          </div>
          <p className="text-right">
            <span className="text-[11px] text-[#B0947E]">
              Designed and developed by{' '}
            </span>
            <span className="text-xs font-bold text-[#E6A972]">
              Praful Kumar
            </span>
          </p>
        </div>
      </footer>

      {/* Modals & Big Screen Visualizer */}
      <AddHookModal
        isOpen={addHookOpen}
        customCrates={customCrates}
        defaultAddedBy={profile.displayName}
        isAuthenticated={isAuthenticated}
        onSignIn={handleDashboardSignIn}
        onClose={() => setAddHookOpen(false)}
        onAddToQueue={(track, playNext) => {
          addTrackToQueue({ ...track, addedBy: profile.displayName }, playNext);
          showToast(`Queued "${track.title || 'Custom Track'}"`);
        }}
        onCreateCustomCrate={async (crateName, coverImage, track) => {
          const res = await createCustomCrate({
            name: crateName,
            coverImage,
            track: { ...track, addedBy: profile.displayName },
          });
          if (res.ok) {
            showToast(`Saved "${crateName}" crate to your profile`);
            return res.crate;
          }
          showToast(res.error || 'Could not create custom crate');
          return null;
        }}
        onAddTrackToExistingCrate={async (crateId, track) => {
          const res = await addTrackToCustomCrate(crateId, {
            ...track,
            addedBy: profile.displayName,
          });
          if (res.ok) {
            showToast(`Added hook to "${res.crate.name}"`);
            return res.crate;
          }
          showToast(res.error || 'Could not update custom crate');
          return null;
        }}
      />

      <PartyTVVisualizer
        isOpen={tvOpen}
        roomCode={room.code}
        currentTrack={activeDeckRuntime.track ?? room.nowPlaying.track}
        nextTrack={room.queue[0] ?? room.nowPlaying.nextTrack}
        isPlaying={activeDeckRuntime.isPlaying}
        currentTimeSec={activeDeckRuntime.currentTime}
        secondsUntilMix={engine.secondsUntilMix}
        reactions={reactions}
        onTogglePlay={() => engine.togglePlayDeck(engine.activeDeck)}
        onMixNow={engine.mixNow}
        onClose={() => setTvOpen(false)}
      />

      {/* Non-blocking Toast Feedback */}
      {(toast || errorMsg) && (
        <div
          role="status"
          className="liquid-glass-card fixed bottom-5 right-5 z-50 rounded-xl border border-[#C87D4B]/60 px-4 py-2.5 text-xs font-medium text-[#FAF6EC]"
        >
          {errorMsg || toast}
        </div>
      )}
    </div>
  );
}
