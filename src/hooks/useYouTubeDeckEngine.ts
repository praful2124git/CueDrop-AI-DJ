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

function computeMixTiming(
  track: TrackItem,
  measuredDuration: number,
  hookOnly: boolean,
  crossfadeSec: number
): { startSec: number; targetOut: number; mixStartSec: number } {
  const dur = measuredDuration > 15 ? measuredDuration : track.durationSec || 210;
  const safeStart = hookOnly
    ? Math.max(0, Math.min(track.hookStartSec, Math.max(0, dur - 14)))
    : 0;
  const rawOut = hookOnly ? track.hookEndSec : Math.max(15, dur - 2);
  const clampedOut = Math.min(rawOut, Math.max(safeStart + 8, dur - 1.5));
  const targetOut = Math.max(safeStart + 8, clampedOut);
  const fadeLead = Math.min(crossfadeSec, Math.max(2, (targetOut - safeStart) * 0.45));
  const mixStartSec = Math.max(safeStart + 4, targetOut - fadeLead);
  return { startSec: safeStart, targetOut, mixStartSec };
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

  // Stores the key of the OUTGOING deck+track that already initiated auto-mix so it cannot double-fire,
  // while NEVER blocking the incoming track from auto-mixing when its own hook finishes.
  const autoTriggeredKeyRef = useRef<string | null>(null);
  const initialBootstrappedRef = useRef<boolean>(false);
  const manualCuedRef = useRef<Record<DeckId, boolean>>({ A: false, B: false });
  const shouldPlayOnLoadRef = useRef<Record<DeckId, boolean>>({ A: false, B: false });
  const expectedStartSecRef = useRef<Record<DeckId, number | null>>({ A: null, B: null });
  const recentlyConsumedIdsRef = useRef<Set<string>>(new Set());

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
      shouldPlayOnLoadRef.current[deckId] = autoPlay;
      expectedStartSecRef.current[deckId] = autoPlay && hookOnlyRef.current ? startSec : null;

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
      const outgoingState = currentActive === 'A' ? deckARef.current : deckBRef.current;
      const incomingState = targetDeck === 'A' ? deckARef.current : deckBRef.current;
      const setIncoming = targetDeck === 'A' ? setDeckA : setDeckB;
      const setOutgoing = currentActive === 'A' ? setDeckA : setDeckB;

      const hasManualCue = manualCuedRef.current[targetDeck] && Boolean(incomingState.track);
      const resolverNext = getNextForDeckRef.current?.(
        targetDeck,
        outgoingState.track?.id
      );
      const safeResolverNext =
        resolverNext && !recentlyConsumedIdsRef.current.has(resolverNext.id)
          ? resolverNext
          : null;
      const queueCandidate =
        queueRef.current.find(
          (q) =>
            q.id !== outgoingState.track?.id &&
            !recentlyConsumedIdsRef.current.has(q.id)
        ) ??
        queueRef.current.find((q) => q.id !== outgoingState.track?.id) ??
        queueRef.current[0] ??
        null;

      const nextTrack =
        overrideNextTrack ??
        (hasManualCue ? incomingState.track : null) ??
        safeResolverNext ??
        queueCandidate ??
        incomingState.track ??
        null;

      manualCuedRef.current[targetDeck] = false;

      if (!nextTrack) {
        onToast('No track queued for the opposite deck — add tracks to continue.');
        return;
      }

      let trackConsumedId = consumedId;
      if (!trackConsumedId && queueRef.current.some((q) => q.id === nextTrack.id)) {
        trackConsumedId = nextTrack.id;
      }
      if (trackConsumedId) {
        recentlyConsumedIdsRef.current.add(trackConsumedId);
      }
      onTrackConsumedRef.current?.(targetDeck, nextTrack);

      const startSec = hookOnlyRef.current ? nextTrack.hookStartSec : 0;
      isCrossfadingRef.current = true;
      setIsCrossfading(true);

      // Mark ONLY the outgoing track as having triggered its crossfade,
      // and clear when the incoming deck takes over.
      autoTriggeredKeyRef.current = outgoingState.track
        ? `${currentActive}:${outgoingState.track.id}`
        : null;
      shouldPlayOnLoadRef.current[targetDeck] = true;
      expectedStartSecRef.current[targetDeck] = hookOnlyRef.current ? startSec : null;

      setIncoming((prev) => ({
        ...prev,
        track: nextTrack,
        currentTime: startSec,
        isPlaying: true,
        errorMsg: null,
      }));

      try {
        incomingPlayer?.setVolume(0);
        const alreadyLoadedSameVideo =
          incomingState.track?.youtubeId === nextTrack.youtubeId;
        const playerState = incomingPlayer?.getPlayerState?.();
        const isPausedSameVideo = alreadyLoadedSameVideo && playerState === 2;

        if (isPausedSameVideo && incomingPlayer) {
          const curTime = incomingPlayer.getCurrentTime?.() ?? 0;
          if (Math.abs(curTime - startSec) > 2) {
            incomingPlayer.seekTo(startSec, true);
          }
          incomingPlayer.playVideo();
        } else {
          incomingPlayer?.loadVideoById({
            videoId: nextTrack.youtubeId,
            startSeconds: startSec,
          });
        }
      } catch {
        // Ignore if initializing
      }

      setTimeout(() => {
        if (!isCrossfadingRef.current) return;
        try {
          const st = incomingPlayer?.getPlayerState?.();
          if (st !== 1 && st !== 3) {
            incomingPlayer?.playVideo();
          }
        } catch {
          // Ignore
        }
      }, 1100);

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

      const finishTransition = () => {
        isCrossfadingRef.current = false;
        setIsCrossfading(false);
        activeDeckRef.current = targetDeck;
        setActiveDeck(targetDeck);
        // Reset trigger lock so the new active deck can auto-mix when its hook ends
        autoTriggeredKeyRef.current = null;

        try {
          outgoingPlayer?.pauseVideo();
        } catch {
          // Ignore
        }
        setOutgoing((prev) => ({ ...prev, isPlaying: false }));

        try {
          const inState = incomingPlayer?.getPlayerState?.();
          if (inState !== 1 && inState !== 3) {
            incomingPlayer?.playVideo();
          }
        } catch {
          // Ignore
        }

        onSyncPlayback({
          activeDeck: targetDeck,
          track: nextTrack,
          isPlaying: true,
          currentTimeSec: startSec,
          crossfading: false,
        });

        // Pre-cue the following track onto the now-free outgoing deck
        const resolverAfter = getNextForDeckRef.current?.(currentActive, nextTrack.id);
        const upcomingAfter =
          (resolverAfter &&
          resolverAfter.id !== trackConsumedId &&
          !recentlyConsumedIdsRef.current.has(resolverAfter.id)
            ? resolverAfter
            : null) ??
          queueRef.current.find(
            (q) =>
              q.id !== nextTrack.id &&
              q.id !== trackConsumedId &&
              !recentlyConsumedIdsRef.current.has(q.id)
          );
        if (upcomingAfter) {
          setTimeout(() => {
            cueDeck(currentActive, upcomingAfter, false);
          }, 350);
        }
      };

      const step = () => {
        const elapsed = performance.now() - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased =
          progress < 0.5
            ? 2 * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 2) / 2;
        const nextXf = fromXf + (toXf - fromXf) * eased;
        handleSetCrossfader(nextXf);

        if (progress < 1) {
          crossfadeAnimRef.current = requestAnimationFrame(step);
        } else {
          finishTransition();
        }
      };

      // Safety timer fallback in case browser tab is backgrounded and throttles requestAnimationFrame
      setTimeout(() => {
        if (isCrossfadingRef.current && activeDeckRef.current === currentActive) {
          if (crossfadeAnimRef.current) cancelAnimationFrame(crossfadeAnimRef.current);
          handleSetCrossfader(toXf);
          finishTransition();
        }
      }, durationMs + 400);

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
                const startSeconds = hookOnlyRef.current
                  ? existingTrack.hookStartSec
                  : 0;
                if (shouldPlayOnLoadRef.current[deckId]) {
                  player?.loadVideoById({
                    videoId: existingTrack.youtubeId,
                    startSeconds,
                  });
                  player?.playVideo();
                } else {
                  player?.cueVideoById({
                    videoId: existingTrack.youtubeId,
                    startSeconds,
                  });
                }
              }
            },
            onStateChange: (event: { data: number }) => {
              const state = event.data;
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;

              if (state === YTState.CUED && shouldPlayOnLoadRef.current[deckId]) {
                const player = isA ? playerARef.current : playerBRef.current;
                try {
                  player?.playVideo();
                } catch {
                  // Ignore
                }
                return;
              }

              if (state === YTState.PLAYING) {
                shouldPlayOnLoadRef.current[deckId] = false;
                const player = isA ? playerARef.current : playerBRef.current;
                const expectedStart = expectedStartSecRef.current[deckId];
                expectedStartSecRef.current[deckId] = null;
                if (
                  expectedStart !== null &&
                  expectedStart > 4 &&
                  hookOnlyRef.current &&
                  player
                ) {
                  try {
                    const nowSec = player.getCurrentTime?.() ?? 0;
                    if (nowSec < expectedStart - 3) {
                      player.seekTo(expectedStart, true);
                    }
                  } catch {
                    // Ignore
                  }
                }
                setDeck((prev) => ({ ...prev, isPlaying: true, errorMsg: null }));

                // If user started playback directly on this deck while the other deck isn't playing,
                // promote this deck as activeDeck so auto-mix monitors the playing deck.
                const otherPlaying = isA
                  ? deckBRef.current.isPlaying
                  : deckARef.current.isPlaying;
                if (
                  !isCrossfadingRef.current &&
                  activeDeckRef.current !== deckId &&
                  !otherPlaying
                ) {
                  activeDeckRef.current = deckId;
                  setActiveDeck(deckId);
                  handleSetCrossfader(deckId === 'A' ? 0 : 100);
                }
              } else if (state === YTState.PAUSED) {
                if (shouldPlayOnLoadRef.current[deckId]) {
                  const player = isA ? playerARef.current : playerBRef.current;
                  try {
                    player?.playVideo();
                  } catch {
                    // Ignore
                  }
                } else {
                  setDeck((prev) => ({ ...prev, isPlaying: false }));
                }
              } else if (state === YTState.ENDED) {
                shouldPlayOnLoadRef.current[deckId] = false;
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
              shouldPlayOnLoadRef.current[deckId] = false;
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
  }, [applyVolumesFromCrossfader, enabled, handleSetCrossfader, onToast, startCrossfade]);

  // Bootstrap Deck A & Deck B tracks from initial room state once
  useEffect(() => {
    if (!enabled || initialBootstrappedRef.current) return;
    if (initialTrack) {
      initialBootstrappedRef.current = true;
      cueDeck('A', initialTrack, false);
      const nextForB =
        getNextForDeckRef.current?.('B', initialTrack.id) ?? queue[0] ?? null;
      if (nextForB) {
        cueDeck('B', nextForB, false);
      }
    }
  }, [cueDeck, enabled, initialTrack, queue]);

  // Keep standby deck pre-cued with top queued or deck-playlist track when idle
  useEffect(() => {
    for (const id of Array.from(recentlyConsumedIdsRef.current)) {
      if (!queue.some((q) => q.id === id)) {
        recentlyConsumedIdsRef.current.delete(id);
      }
    }
    if (!enabled || isCrossfadingRef.current) return;
    const standby: DeckId = activeDeck === 'A' ? 'B' : 'A';
    const standbyState = standby === 'A' ? deckARef.current : deckBRef.current;
    const liveTrackId =
      activeDeck === 'A' ? deckARef.current.track?.id : deckBRef.current.track?.id;
    if (manualCuedRef.current[standby] && standbyState.track) return;
    const resolverNext = getNextForDeckRef.current?.(standby, liveTrackId);
    const nextCandidate =
      (resolverNext && !recentlyConsumedIdsRef.current.has(resolverNext.id)
        ? resolverNext
        : null) ??
      queue.find(
        (q) => q.id !== liveTrackId && !recentlyConsumedIdsRef.current.has(q.id)
      ) ??
      null;
    if (
      nextCandidate &&
      !standbyState.isPlaying &&
      standbyState.track?.id !== nextCandidate.id
    ) {
      cueDeck(standby, nextCandidate, false);
    }
  }, [activeDeck, cueDeck, enabled, queue]);

  // 250ms Hook Monitor & Auto-Mix Loop
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      const pA = playerARef.current;
      const pB = playerBRef.current;

      const aIsActuallyPlaying =
        deckARef.current.isPlaying || pA?.getPlayerState?.() === 1;
      const bIsActuallyPlaying =
        deckBRef.current.isPlaying || pB?.getPlayerState?.() === 1;

      if (pA && aIsActuallyPlaying) {
        try {
          const cur = pA.getCurrentTime() || 0;
          const dur = pA.getDuration() || deckARef.current.duration;
          setDeckA((prev) => ({
            ...prev,
            isPlaying: true,
            currentTime: cur,
            duration: dur > 0 ? dur : prev.duration,
          }));
        } catch {
          // Ignore
        }
      }

      if (pB && bIsActuallyPlaying) {
        try {
          const cur = pB.getCurrentTime() || 0;
          const dur = pB.getDuration() || deckBRef.current.duration;
          setDeckB((prev) => ({
            ...prev,
            isPlaying: true,
            currentTime: cur,
            duration: dur > 0 ? dur : prev.duration,
          }));
        } catch {
          // Ignore
        }
      }

      // If only one deck is playing and not crossfading, ensure activeDeck matches it
      if (!isCrossfadingRef.current) {
        if (aIsActuallyPlaying && !bIsActuallyPlaying && activeDeckRef.current !== 'A') {
          activeDeckRef.current = 'A';
          setActiveDeck('A');
        } else if (
          bIsActuallyPlaying &&
          !aIsActuallyPlaying &&
          activeDeckRef.current !== 'B'
        ) {
          activeDeckRef.current = 'B';
          setActiveDeck('B');
        }
      }

      const currentActive = activeDeckRef.current;
      const activeRuntime =
        currentActive === 'A' ? deckARef.current : deckBRef.current;
      const activePlayer = currentActive === 'A' ? pA : pB;
      const activePlayingNow =
        currentActive === 'A' ? aIsActuallyPlaying : bIsActuallyPlaying;

      if (
        activePlayingNow &&
        activeRuntime.track &&
        activePlayer &&
        autoDjRef.current &&
        !isCrossfadingRef.current
      ) {
        try {
          const cur = activePlayer.getCurrentTime() || 0;
          const dur = activePlayer.getDuration() || activeRuntime.track.durationSec;
          const { mixStartSec } = computeMixTiming(
            activeRuntime.track,
            dur,
            hookOnlyRef.current,
            crossfadeSecRef.current
          );
          const triggerKey = `${currentActive}:${activeRuntime.track.id}`;

          if (cur >= mixStartSec && autoTriggeredKeyRef.current !== triggerKey) {
            autoTriggeredKeyRef.current = triggerKey;
            startCrossfade();
          }
        } catch {
          // Ignore
        }
      }
    }, 250);

    return () => clearInterval(timer);
  }, [enabled, startCrossfade]);

  // Periodic room state sync while playing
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
      const otherRuntime = deckId === 'A' ? deckBRef.current : deckARef.current;
      const setDeck = deckId === 'A' ? setDeckA : setDeckB;

      if (!runtime.track || !player) return;

      if (runtime.isPlaying) {
        shouldPlayOnLoadRef.current[deckId] = false;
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
        autoTriggeredKeyRef.current = null;
        shouldPlayOnLoadRef.current[deckId] = true;

        // If starting solo or crossfader favors the other deck, bring this deck live
        if (!otherRuntime.isPlaying) {
          activeDeckRef.current = deckId;
          setActiveDeck(deckId);
          handleSetCrossfader(deckId === 'A' ? 0 : 100);
        } else if (deckId === 'A' && crossfaderRef.current > 85) {
          handleSetCrossfader(0);
          activeDeckRef.current = 'A';
          setActiveDeck('A');
        } else if (deckId === 'B' && crossfaderRef.current < 15) {
          handleSetCrossfader(100);
          activeDeckRef.current = 'B';
          setActiveDeck('B');
        }

        const { startSec, targetOut } = computeMixTiming(
          runtime.track,
          runtime.duration || runtime.track.durationSec,
          hookOnlyRef.current,
          crossfadeSecRef.current
        );

        if (
          hookOnlyRef.current &&
          (runtime.currentTime < startSec - 2 || runtime.currentTime >= targetOut - 2)
        ) {
          player.seekTo(startSec, true);
          setDeck((prev) => ({ ...prev, currentTime: startSec }));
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

  const jumpToHook = useCallback(
    (deckId: DeckId) => {
      const runtime = deckId === 'A' ? deckARef.current : deckBRef.current;
      if (!runtime.track) return;
      seekDeck(deckId, runtime.track.hookStartSec);
    },
    [seekDeck]
  );

  const loadAndPlayImmediately = useCallback(
    (track: TrackItem, consumedId?: string) => {
      const activeRuntime =
        activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
      if (!activeRuntime.isPlaying) {
        const target = activeDeckRef.current;
        autoTriggeredKeyRef.current = null;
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
  const secondsUntilMix = activeRuntime.track
    ? Math.max(
        0,
        Math.round(
          computeMixTiming(
            activeRuntime.track,
            activeRuntime.duration || activeRuntime.track.durationSec,
            hookOnlyMode,
            crossfadeSec
          ).mixStartSec - activeRuntime.currentTime
        )
      )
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
