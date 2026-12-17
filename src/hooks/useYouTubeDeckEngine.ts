import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeckId, DeckRuntime, NowPlayingState, TrackItem } from '../types/dj';

interface YTPlayerInstance {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string,
        config: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED: -1;
        ENDED: 0;
        PLAYING: 1;
        PAUSED: 2;
        BUFFERING: 3;
        CUED: 5;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevReady) prevReady();
      resolve();
    };
    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

interface UseYouTubeDeckEngineParams {
  enabled: boolean;
  initialTrack: TrackItem | null;
  queue: TrackItem[];
  hookOnlyMode: boolean;
  autoDjEnabled: boolean;
  crossfadeSec: number;
  getNextForDeck?: (targetDeck: DeckId, excludeTrackId?: string) => TrackItem | null;
  onTrackConsumed?: (targetDeck: DeckId, track: TrackItem) => void;
  onSyncPlayback: (
    nowPlaying: Partial<NowPlayingState>,
    consumedTrackId?: string
  ) => void;
  onToast: (message: string) => void;
}

export function useYouTubeDeckEngine({
  enabled,
  initialTrack,
  queue,
  hookOnlyMode,
  autoDjEnabled,
  crossfadeSec,
  getNextForDeck,
  onTrackConsumed,
  onSyncPlayback,
  onToast,
}: UseYouTubeDeckEngineParams) {
  const playerARef = useRef<YTPlayerInstance | null>(null);
  const playerBRef = useRef<YTPlayerInstance | null>(null);

  const [activeDeck, setActiveDeck] = useState<DeckId>('A');
  const activeDeckRef = useRef<DeckId>('A');

  const [crossfader, setCrossfader] = useState<number>(0); // 0 = A, 100 = B
  const crossfaderRef = useRef<number>(0);

  const [masterVolume, setMasterVolume] = useState<number>(88);
  const masterVolumeRef = useRef<number>(88);

  const [isCrossfading, setIsCrossfading] = useState<boolean>(false);
  const isCrossfadingRef = useRef<boolean>(false);
  const crossfadeAnimRef = useRef<number | null>(null);

  const [deckA, setDeckA] = useState<DeckRuntime>({
    deckId: 'A',
    track: null,
    isReady: false,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 88,
    errorMsg: null,
  });

  const [deckB, setDeckB] = useState<DeckRuntime>({
    deckId: 'B',
    track: null,
    isReady: false,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 0,
    errorMsg: null,
  });

  const deckARef = useRef(deckA);
  const deckBRef = useRef(deckB);
  deckARef.current = deckA;
  deckBRef.current = deckB;

  const queueRef = useRef(queue);
  queueRef.current = queue;

  const hookOnlyRef = useRef(hookOnlyMode);
  hookOnlyRef.current = hookOnlyMode;

  const autoDjRef = useRef(autoDjEnabled);
  autoDjRef.current = autoDjEnabled;

  const crossfadeSecRef = useRef(crossfadeSec);
  crossfadeSecRef.current = crossfadeSec;

  const getNextForDeckRef = useRef(getNextForDeck);
  getNextForDeckRef.current = getNextForDeck;

  const onTrackConsumedRef = useRef(onTrackConsumed);
  onTrackConsumedRef.current = onTrackConsumed;

  const autoTriggeredForTrackRef = useRef<string | null>(null);
  const initialBootstrappedRef = useRef<boolean>(false);
  const manualCuedRef = useRef<Record<DeckId, boolean>>({ A: false, B: false });

  const applyVolumesFromCrossfader = useCallback(
    (xf: number, master: number) => {
      const t = Math.max(0, Math.min(1, xf / 100));
      const volA = Math.round(Math.cos(t * Math.PI * 0.5) * master);
      const volB = Math.round(Math.sin(t * Math.PI * 0.5) * master);
      try {
        playerARef.current?.setVolume(volA);
        playerBRef.current?.setVolume(volB);
      } catch {
        // Player not ready yet
      }
      setDeckA((prev) => ({ ...prev, volume: volA }));
      setDeckB((prev) => ({ ...prev, volume: volB }));
    },
    []
  );

  const handleSetCrossfader = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(100, val));
      crossfaderRef.current = clamped;
      setCrossfader(clamped);
      applyVolumesFromCrossfader(clamped, masterVolumeRef.current);
    },
    [applyVolumesFromCrossfader]
  );

  const handleSetMasterVolume = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(100, val));
      masterVolumeRef.current = clamped;
      setMasterVolume(clamped);
      applyVolumesFromCrossfader(crossfaderRef.current, clamped);
    },
    [applyVolumesFromCrossfader]
  );

  const cueDeck = useCallback(
    (deckId: DeckId, track: TrackItem, autoPlay = false, isManual = false) => {
      const player = deckId === 'A' ? playerARef.current : playerBRef.current;
      const setDeck = deckId === 'A' ? setDeckA : setDeckB;
      const startSec = hookOnlyRef.current ? track.hookStartSec : 0;

      manualCuedRef.current[deckId] = isManual && !autoPlay;

      setDeck((prev) => ({
        ...prev,
        track,
        currentTime: startSec,
        duration: track.durationSec,
        errorMsg: null,
        isPlaying: autoPlay,
      }));

      if (player) {
        try {
          if (autoPlay) {
            player.loadVideoById({ videoId: track.youtubeId, startSeconds: startSec });
          } else {
            player.cueVideoById({ videoId: track.youtubeId, startSeconds: startSec });
          }
        } catch {
          // Ignore until ready
        }
      }
    },
    []
  );

  const startCrossfade = useCallback(
    (overrideNextTrack?: TrackItem, consumedId?: string) => {
      if (isCrossfadingRef.current) return;

      const currentActive = activeDeckRef.current;
      const targetDeck: DeckId = currentActive === 'A' ? 'B' : 'A';
      const incomingPlayer =
        targetDeck === 'A' ? playerARef.current : playerBRef.current;
      const outgoingPlayer =
        currentActive === 'A' ? playerARef.current : playerBRef.current;
      const incomingState = targetDeck === 'A' ? deckARef.current : deckBRef.current;
      const setIncoming = targetDeck === 'A' ? setDeckA : setDeckB;
      const setOutgoing = currentActive === 'A' ? setDeckA : setDeckB;

      const hasManualCue = manualCuedRef.current[targetDeck] && Boolean(incomingState.track);
      const resolverNext = getNextForDeckRef.current?.(targetDeck);
      let nextTrack =
        overrideNextTrack ??
        (hasManualCue ? incomingState.track : null) ??
        resolverNext ??
        incomingState.track ??
        queueRef.current[0] ??
        null;
      manualCuedRef.current[targetDeck] = false;
      let trackConsumedId = consumedId;

      if (!nextTrack) {
        onToast('No track queued for the opposite deck — add tracks to continue.');
        return;
      }

      if (!trackConsumedId && queueRef.current[0]?.id === nextTrack.id) {
        trackConsumedId = nextTrack.id;
      }
      onTrackConsumedRef.current?.(targetDeck, nextTrack);

      const startSec = hookOnlyRef.current ? nextTrack.hookStartSec : 0;
      isCrossfadingRef.current = true;
      setIsCrossfading(true);
      autoTriggeredForTrackRef.current = nextTrack.id;

      // Load & start incoming player silently
      setIncoming((prev) => ({
        ...prev,
        track: nextTrack,
        currentTime: startSec,
        isPlaying: true,
        errorMsg: null,
      }));

      try {
        incomingPlayer?.setVolume(0);
        incomingPlayer?.loadVideoById({
          videoId: nextTrack.youtubeId,
          startSeconds: startSec,
        });
        incomingPlayer?.playVideo();
      } catch {
        // Ignore if initializing
      }

      const fromXf = crossfaderRef.current;
      const toXf = targetDeck === 'B' ? 100 : 0;
      const durationMs = Math.max(1500, crossfadeSecRef.current * 1000);
      const startTime = performance.now();

      onSyncPlayback(
        {
          activeDeck: targetDeck,
          track: nextTrack,
          isPlaying: true,
          currentTimeSec: startSec,
          crossfading: true,
        },
        trackConsumedId
      );

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        // Smooth ease-in-out
        const eased =
          progress < 0.5
            ? 2 * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 2) / 2;
        const nextXf = fromXf + (toXf - fromXf) * eased;
        handleSetCrossfader(nextXf);

        if (progress < 1) {
          crossfadeAnimRef.current = requestAnimationFrame(step);
        } else {
          isCrossfadingRef.current = false;
          setIsCrossfading(false);
          activeDeckRef.current = targetDeck;
          setActiveDeck(targetDeck);

          try {
            outgoingPlayer?.pauseVideo();
          } catch {
            // Ignore
          }
          setOutgoing((prev) => ({ ...prev, isPlaying: false }));

          onSyncPlayback({
            activeDeck: targetDeck,
            track: nextTrack,
            isPlaying: true,
            currentTimeSec: startSec,
            crossfading: false,
          });

          // Pre-cue the following track on the now-free outgoing deck
          const upcomingAfter =
            getNextForDeckRef.current?.(currentActive, nextTrack!.id) ??
            queueRef.current.find(
              (q) => q.id !== nextTrack!.id && q.id !== trackConsumedId
            );
          if (upcomingAfter) {
            setTimeout(() => {
              cueDeck(currentActive, upcomingAfter, false);
            }, 350);
          }
        }
      };

      if (crossfadeAnimRef.current) cancelAnimationFrame(crossfadeAnimRef.current);
      crossfadeAnimRef.current = requestAnimationFrame(step);
    },
    [cueDeck, handleSetCrossfader, onSyncPlayback, onToast]
  );

  // Initialize YouTube IFrame Players
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    loadYouTubeIframeApi().then(() => {
      if (cancelled || !window.YT?.Player) return;

      const makeConfig = (deckId: DeckId) => {
        const isA = deckId === 'A';
        const setDeck = isA ? setDeckA : setDeckB;
        return {
          height: '100%',
          width: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              setDeck((prev) => ({ ...prev, isReady: true }));
              applyVolumesFromCrossfader(
                crossfaderRef.current,
                masterVolumeRef.current
              );
              const existingTrack = isA
                ? deckARef.current.track
                : deckBRef.current.track;
              if (existingTrack) {
                const player = isA ? playerARef.current : playerBRef.current;
                player?.cueVideoById({
                  videoId: existingTrack.youtubeId,
                  startSeconds: hookOnlyRef.current
                    ? existingTrack.hookStartSec
                    : 0,
                });
              }
            },
            onStateChange: (event: { data: number }) => {
              const state = event.data;
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;
              if (state === YTState.PLAYING) {
                setDeck((prev) => ({ ...prev, isPlaying: true, errorMsg: null }));
              } else if (state === YTState.PAUSED) {
                setDeck((prev) => ({ ...prev, isPlaying: false }));
              } else if (state === YTState.ENDED) {
                setDeck((prev) => ({ ...prev, isPlaying: false }));
                if (
                  activeDeckRef.current === deckId &&
                  autoDjRef.current &&
                  !isCrossfadingRef.current
                ) {
                  startCrossfade();
                }
              }
            },
            onError: (event: { data: number }) => {
              const msg =
                event.data === 101 || event.data === 150
                  ? 'Embed restricted by label — auto-skipping to next track'
                  : 'YouTube playback error — skipping to next track';
              setDeck((prev) => ({ ...prev, errorMsg: msg, isPlaying: false }));
              if (activeDeckRef.current === deckId && !isCrossfadingRef.current) {
                onToast(msg);
                setTimeout(() => {
                  startCrossfade();
                }, 600);
              }
            },
          },
        };
      };

      const elA = document.getElementById('yt-deck-a');
      const elB = document.getElementById('yt-deck-b');
      if (elA && !playerARef.current) {
        playerARef.current = new window.YT.Player('yt-deck-a', makeConfig('A'));
      }
      if (elB && !playerBRef.current) {
        playerBRef.current = new window.YT.Player('yt-deck-b', makeConfig('B'));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [applyVolumesFromCrossfader, enabled, onToast, startCrossfade]);

  // Bootstrap Deck A & Deck B tracks from initial room state once
  useEffect(() => {
    if (!enabled || initialBootstrappedRef.current) return;
    if (initialTrack) {
      initialBootstrappedRef.current = true;
      cueDeck('A', initialTrack, false);
      if (queue[0]) {
        cueDeck('B', queue[0], false);
      }
    }
  }, [cueDeck, enabled, initialTrack, queue]);

  // Keep standby deck pre-cued with top queued or deck-playlist track when idle
  useEffect(() => {
    if (!enabled || isCrossfadingRef.current) return;
    const standby: DeckId = activeDeck === 'A' ? 'B' : 'A';
    const standbyState = standby === 'A' ? deckARef.current : deckBRef.current;
    if (manualCuedRef.current[standby] && standbyState.track) return;
    const nextCandidate = getNextForDeckRef.current?.(standby) ?? queue[0] ?? null;
    if (
      nextCandidate &&
      !standbyState.isPlaying &&
      standbyState.track?.id !== nextCandidate.id
    ) {
      cueDeck(standby, nextCandidate, false);
    }
  }, [activeDeck, cueDeck, enabled, queue]);

  // 200ms Hook Monitor & Time Sync Loop
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      const pA = playerARef.current;
      const pB = playerBRef.current;

      if (pA && deckARef.current.isPlaying) {
        try {
          const cur = pA.getCurrentTime() || 0;
          const dur = pA.getDuration() || deckARef.current.duration;
          setDeckA((prev) => ({
            ...prev,
            currentTime: cur,
            duration: dur > 0 ? dur : prev.duration,
          }));
        } catch {
          // Ignore
        }
      }

      if (pB && deckBRef.current.isPlaying) {
        try {
          const cur = pB.getCurrentTime() || 0;
          const dur = pB.getDuration() || deckBRef.current.duration;
          setDeckB((prev) => ({
            ...prev,
            currentTime: cur,
            duration: dur > 0 ? dur : prev.duration,
          }));
        } catch {
          // Ignore
        }
      }

      const currentActive = activeDeckRef.current;
      const activeRuntime =
        currentActive === 'A' ? deckARef.current : deckBRef.current;
      const activePlayer = currentActive === 'A' ? pA : pB;

      if (
        activeRuntime.isPlaying &&
        activeRuntime.track &&
        activePlayer &&
        autoDjRef.current &&
        !isCrossfadingRef.current
      ) {
        try {
          const cur = activePlayer.getCurrentTime() || 0;
          const dur = activePlayer.getDuration() || activeRuntime.track.durationSec;
          const targetOut = hookOnlyRef.current
            ? Math.min(activeRuntime.track.hookEndSec, dur > 15 ? dur - 1 : activeRuntime.track.hookEndSec)
            : Math.max(15, dur - 1);

          const mixStartSec = Math.max(
            (hookOnlyRef.current ? activeRuntime.track.hookStartSec : 0) + 4,
            targetOut - crossfadeSecRef.current
          );

          if (
            cur >= mixStartSec &&
            autoTriggeredForTrackRef.current !== activeRuntime.track.id
          ) {
            startCrossfade();
          }
        } catch {
          // Ignore
        }
      }
    }, 250);

    return () => clearInterval(timer);
  }, [enabled, startCrossfade]);

  // Periodic room state sync while playing (every 2s so guest phones & TV show accurate progress)
  useEffect(() => {
    if (!enabled) return;
    const syncTimer = setInterval(() => {
      const currentActive = activeDeckRef.current;
      const runtime = currentActive === 'A' ? deckARef.current : deckBRef.current;
      if (runtime.track && runtime.isPlaying) {
        onSyncPlayback({
          activeDeck: currentActive,
          track: runtime.track,
          isPlaying: true,
          currentTimeSec: Math.floor(runtime.currentTime),
          crossfading: isCrossfadingRef.current,
        });
      }
    }, 2000);
    return () => clearInterval(syncTimer);
  }, [enabled, onSyncPlayback]);

  const togglePlayDeck = useCallback(
    (deckId: DeckId) => {
      const player = deckId === 'A' ? playerARef.current : playerBRef.current;
      const runtime = deckId === 'A' ? deckARef.current : deckBRef.current;
      const setDeck = deckId === 'A' ? setDeckA : setDeckB;

      if (!runtime.track || !player) return;

      if (runtime.isPlaying) {
        player.pauseVideo();
        setDeck((prev) => ({ ...prev, isPlaying: false }));
        if (deckId === activeDeckRef.current) {
          onSyncPlayback({
            activeDeck: deckId,
            track: runtime.track,
            isPlaying: false,
            currentTimeSec: Math.floor(runtime.currentTime),
          });
        }
      } else {
        // Ensure active deck is audible
        if (deckId === 'A' && crossfaderRef.current > 85) {
          handleSetCrossfader(0);
          activeDeckRef.current = 'A';
          setActiveDeck('A');
        } else if (deckId === 'B' && crossfaderRef.current < 15) {
          handleSetCrossfader(100);
          activeDeckRef.current = 'B';
          setActiveDeck('B');
        }

        const startSec = hookOnlyRef.current ? runtime.track.hookStartSec : 0;
        if (
          hookOnlyRef.current &&
          (runtime.currentTime < runtime.track.hookStartSec - 2 ||
            runtime.currentTime >= runtime.track.hookEndSec - 2)
        ) {
          player.seekTo(startSec, true);
        }
        applyVolumesFromCrossfader(
          crossfaderRef.current,
          masterVolumeRef.current
        );
        player.playVideo();
        setDeck((prev) => ({ ...prev, isPlaying: true }));
        onSyncPlayback({
          activeDeck: deckId,
          track: runtime.track,
          isPlaying: true,
          currentTimeSec: Math.floor(runtime.currentTime),
        });
      }
    },
    [applyVolumesFromCrossfader, handleSetCrossfader, onSyncPlayback]
  );

  const seekDeck = useCallback((deckId: DeckId, seconds: number) => {
    const player = deckId === 'A' ? playerARef.current : playerBRef.current;
    const setDeck = deckId === 'A' ? setDeckA : setDeckB;
    if (!player) return;
    player.seekTo(seconds, true);
    setDeck((prev) => ({ ...prev, currentTime: seconds }));
  }, []);

  const jumpToHook = useCallback((deckId: DeckId) => {
    const runtime = deckId === 'A' ? deckARef.current : deckBRef.current;
    if (!runtime.track) return;
    seekDeck(deckId, runtime.track.hookStartSec);
  }, [seekDeck]);

  const loadAndPlayImmediately = useCallback(
    (track: TrackItem, consumedId?: string) => {
      const activeRuntime =
        activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
      if (!activeRuntime.isPlaying) {
        // Load straight onto active deck and play
        const target = activeDeckRef.current;
        autoTriggeredForTrackRef.current = null;
        cueDeck(target, track, true);
        applyVolumesFromCrossfader(
          target === 'A' ? 0 : 100,
          masterVolumeRef.current
        );
        handleSetCrossfader(target === 'A' ? 0 : 100);
        onSyncPlayback(
          {
            activeDeck: target,
            track,
            isPlaying: true,
            currentTimeSec: hookOnlyRef.current ? track.hookStartSec : 0,
            crossfading: false,
          },
          consumedId
        );
      } else {
        startCrossfade(track, consumedId);
      }
    },
    [
      applyVolumesFromCrossfader,
      cueDeck,
      handleSetCrossfader,
      onSyncPlayback,
      startCrossfade,
    ]
  );

  const activeRuntime = activeDeck === 'A' ? deckA : deckB;
  const activeTargetOut = activeRuntime.track
    ? hookOnlyMode
      ? activeRuntime.track.hookEndSec
      : Math.max(15, (activeRuntime.duration || activeRuntime.track.durationSec) - 1)
    : 0;
  const secondsUntilMix = activeRuntime.track
    ? Math.max(0, Math.round(activeTargetOut - activeRuntime.currentTime))
    : 0;

  return {
    activeDeck,
    deckA,
    deckB,
    crossfader,
    masterVolume,
    isCrossfading,
    secondsUntilMix,
    setCrossfader: handleSetCrossfader,
    setMasterVolume: handleSetMasterVolume,
    cueDeck,
    togglePlayDeck,
    seekDeck,
    jumpToHook,
    mixNow: () => startCrossfade(),
    loadAndPlayImmediately,
  };
}
