import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GenreId,
  NowPlayingState,
  PartyRoomState,
  ReactionBurst,
  RoomSettings,
  TrackItem,
} from '../types/dj';

const CLIENT_ID_KEY = 'cuedrop_client_id';
const HOST_SECRETS_KEY = 'cuedrop_host_secrets';
const LAST_ROOM_KEY = 'cuedrop_last_room';

function getOrCreateClientId(): string {
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = `c-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

function getHostSecrets(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(HOST_SECRETS_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveHostSecret(code: string, secret: string): void {
  const secrets = getHostSecrets();
  secrets[code] = secret;
  localStorage.setItem(HOST_SECRETS_KEY, JSON.stringify(secrets));
}

export function usePartyRoom() {
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const wsRef = useRef<WebSocket | null>(null);
  const pendingWsQueueRef = useRef<string[]>([]);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [room, setRoom] = useState<PartyRoomState | null>(null);
  const [hostSecret, setHostSecret] = useState<string | null>(null);
  const hostSecretRef = useRef<string | null>(null);
  hostSecretRef.current = hostSecret;

  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reactions, setReactions] = useState<ReactionBurst[]>([]);

  const isHost = Boolean(hostSecret);

  const updateUrlRoomParam = useCallback((code: string, mode?: 'guest' | 'host') => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    if (mode === 'guest') {
      url.searchParams.set('mode', 'guest');
    } else if (mode === 'host') {
      url.searchParams.delete('mode');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const connectWebSocket = useCallback((code: string, mode?: 'guest' | 'host') => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    const isGuestSession =
      mode === 'guest' ||
      new URLSearchParams(window.location.search).get('mode') === 'guest';

    ws.onopen = () => {
      setIsConnected(true);
      const localSecret = getHostSecrets()[code] ?? hostSecretRef.current ?? undefined;
      ws.send(
        JSON.stringify({
          type: 'room:join',
          code,
          clientId: clientIdRef.current,
          hostSecret: isGuestSession ? undefined : localSecret,
          claimHost: !isGuestSession,
        })
      );
      if (pendingWsQueueRef.current.length > 0) {
        const queued = pendingWsQueueRef.current;
        pendingWsQueueRef.current = [];
        for (const msgStr of queued) {
          ws.send(msgStr);
        }
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type: string;
          room?: PartyRoomState;
          code?: string;
          hostSecret?: string;
          error?: string;
          reaction?: ReactionBurst;
        };
        if (msg.type === 'room:host-granted' && msg.code && msg.hostSecret) {
          saveHostSecret(msg.code, msg.hostSecret);
          hostSecretRef.current = msg.hostSecret;
          setHostSecret(msg.hostSecret);
        } else if (msg.type === 'room:state' && msg.room) {
          setRoom(msg.room);
          setIsLoading(false);
        } else if (msg.type === 'room:error' && msg.error) {
          setErrorMsg(msg.error);
          setTimeout(() => setErrorMsg(null), 4000);
        } else if (msg.type === 'reaction:burst' && msg.reaction) {
          const rx = msg.reaction;
          setReactions((prev) => [...prev.slice(-12), rx]);
          setTimeout(() => {
            setReactions((prev) => prev.filter((item) => item.id !== rx.id));
          }, 3200);
        }
      } catch {
        // Ignore malformed payload
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
      reconnectTimerRef.current = setTimeout(() => {
        connectWebSocket(code, mode);
      }, 1800);
    };
  }, []);

  const createFreshRoom = useCallback(
    async (genre: GenreId = 'bollywood-punjabi') => {
      setIsLoading(true);
      try {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ genre }),
        });
        if (!res.ok) throw new Error('Failed to create party room');
        const data = (await res.json()) as {
          room: PartyRoomState;
          hostSecret: string;
        };
        saveHostSecret(data.room.code, data.hostSecret);
        localStorage.setItem(LAST_ROOM_KEY, data.room.code);
        hostSecretRef.current = data.hostSecret;
        setHostSecret(data.hostSecret);
        setRoom(data.room);
        updateUrlRoomParam(data.room.code, 'host');
        connectWebSocket(data.room.code, 'host');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to create room');
      } finally {
        setIsLoading(false);
      }
    },
    [connectWebSocket, updateUrlRoomParam]
  );

  const joinRoomCode = useCallback(
    async (rawCode: string, mode?: 'guest' | 'host') => {
      const code = rawCode.toUpperCase().trim();
      if (!code) return false;
      setIsLoading(true);
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
        if (!res.ok) {
          setErrorMsg(`Party room "${code}" was not found.`);
          setTimeout(() => setErrorMsg(null), 4000);
          setIsLoading(false);
          return false;
        }
        const data = (await res.json()) as { room: PartyRoomState };
        const knownSecret = getHostSecrets()[code] ?? null;
        localStorage.setItem(LAST_ROOM_KEY, code);
        const resolvedSecret = mode === 'guest' ? null : knownSecret;
        hostSecretRef.current = resolvedSecret;
        setHostSecret(resolvedSecret);
        setRoom(data.room);
        updateUrlRoomParam(code, mode);
        connectWebSocket(code, mode);
        setIsLoading(false);
        return true;
      } catch {
        setErrorMsg('Unable to connect to party room.');
        setIsLoading(false);
        return false;
      }
    },
    [connectWebSocket, updateUrlRoomParam]
  );

  const ensureProfileRoom = useCallback(
    async (
      rawCode: string,
      restoreState?: { settings?: RoomSettings; queue?: TrackItem[] }
    ) => {
      const code = rawCode.trim();
      if (!/^\d{4}$/.test(code)) return false;
      if (room?.code === code && hostSecretRef.current) {
        updateUrlRoomParam(code, 'host');
        localStorage.setItem(LAST_ROOM_KEY, code);
        return true;
      }
      setIsLoading(true);
      try {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            preferredCode: code,
            genre: restoreState?.settings?.activeGenre ?? 'bollywood-punjabi',
            restoreState,
          }),
        });
        if (!res.ok) throw new Error('Failed to open permanent profile room');
        const data = (await res.json()) as {
          room: PartyRoomState;
          hostSecret: string;
        };
        saveHostSecret(data.room.code, data.hostSecret);
        localStorage.setItem(LAST_ROOM_KEY, data.room.code);
        hostSecretRef.current = data.hostSecret;
        setHostSecret(data.hostSecret);
        setRoom(data.room);
        updateUrlRoomParam(data.room.code, 'host');
        connectWebSocket(data.room.code, 'host');
        return true;
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to open your permanent room'
        );
        setTimeout(() => setErrorMsg(null), 4000);
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [connectWebSocket, room?.code, updateUrlRoomParam]
  );

  // Bootstrap room on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room')?.toUpperCase().trim();
    const urlMode = params.get('mode') === 'guest' ? 'guest' : undefined;

    if (urlRoom) {
      joinRoomCode(urlRoom, urlMode).then((ok) => {
        if (!ok) {
          // Create the room with this code if not found yet, or create fresh
          createFreshRoom('bollywood-punjabi');
        }
      });
    } else {
      const lastRoom = localStorage.getItem(LAST_ROOM_KEY);
      if (lastRoom && /^\d{4}$/.test(lastRoom) && getHostSecrets()[lastRoom]) {
        joinRoomCode(lastRoom, 'host').then((ok) => {
          if (!ok) createFreshRoom('bollywood-punjabi');
        });
      } else {
        createFreshRoom('bollywood-punjabi');
      }
    }

    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [createFreshRoom, joinRoomCode]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(payload);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    } else if (ws && ws.readyState === WebSocket.CONNECTING) {
      pendingWsQueueRef.current.push(serialized);
    }
  }, []);

  const addTrackToQueue = useCallback(
    (track: Partial<TrackItem>, playNext = false) => {
      if (!room) return;
      sendWs({
        type: 'queue:add',
        code: room.code,
        clientId: clientIdRef.current,
        hostSecret,
        track,
        playNext,
      });
    },
    [hostSecret, room, sendWs]
  );

  const voteTrack = useCallback(
    (trackId: string) => {
      if (!room) return;
      sendWs({
        type: 'queue:vote',
        code: room.code,
        clientId: clientIdRef.current,
        trackId,
      });
    },
    [room, sendWs]
  );

  const removeTrack = useCallback(
    (trackId: string) => {
      if (!room) return;
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const nextQueue = prev.queue.filter((t) => t.id !== trackId);
        return {
          ...prev,
          queue: nextQueue,
          nowPlaying: {
            ...prev.nowPlaying,
            nextTrack: nextQueue[0] ?? null,
          },
        };
      });
      sendWs({
        type: 'queue:remove',
        code: room.code,
        hostSecret: secret,
        trackId,
      });
    },
    [room, sendWs]
  );

  const promoteTrack = useCallback(
    (trackId: string) => {
      if (!room) return;
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      sendWs({
        type: 'queue:promote',
        code: room.code,
        hostSecret: secret,
        trackId,
      });
    },
    [room, sendWs]
  );

  const addWeight = useCallback(
    (trackId: string, delta = 1) => {
      if (!room) return;
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      sendWs({
        type: 'queue:weight',
        code: room.code,
        hostSecret: secret,
        trackId,
        delta,
      });
    },
    [room, sendWs]
  );

  const reorderQueue = useCallback(
    (orderedIds: string[]) => {
      if (!room) return;
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const byId = new Map(prev.queue.map((t) => [t.id, t]));
        const nextQueue: TrackItem[] = [];
        const seen = new Set<string>();
        for (const id of orderedIds) {
          const item = byId.get(id);
          if (item && !seen.has(id)) {
            nextQueue.push(item);
            seen.add(id);
          }
        }
        for (const item of prev.queue) {
          if (!seen.has(item.id)) nextQueue.push(item);
        }
        return {
          ...prev,
          queue: nextQueue,
          nowPlaying: {
            ...prev.nowPlaying,
            nextTrack: nextQueue[0] ?? null,
          },
        };
      });
      sendWs({
        type: 'queue:reorder',
        code: room.code,
        hostSecret: secret,
        orderedIds,
      });
    },
    [room, sendWs]
  );

  const loadCrateToQueue = useCallback(
    (tracks: TrackItem[], replaceQueue = true) => {
      if (!room) return;
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      sendWs({
        type: 'queue:load-crate',
        code: room.code,
        hostSecret: secret,
        tracks,
        replaceQueue,
      });
    },
    [room, sendWs]
  );

  const saveCustomTrack = useCallback(
    (track: Partial<TrackItem>) => {
      if (!room) return;
      sendWs({
        type: 'crate:add-custom',
        code: room.code,
        track,
      });
    },
    [room, sendWs]
  );

  const removeCustomTrack = useCallback(
    (trackId: string) => {
      if (!room) return;
      sendWs({
        type: 'crate:remove-custom',
        code: room.code,
        trackId,
      });
    },
    [room, sendWs]
  );

  const syncPlayback = useCallback(
    (nowPlaying: Partial<NowPlayingState>, consumedTrackId?: string) => {
      if (!room) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const nextQueue = consumedTrackId
          ? prev.queue.filter((t) => t.id !== consumedTrackId)
          : prev.queue;
        return {
          ...prev,
          queue: nextQueue,
          nowPlaying: {
            ...prev.nowPlaying,
            ...nowPlaying,
            nextTrack: nextQueue[0] ?? null,
            updatedAt: Date.now(),
          },
        };
      });
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      sendWs({
        type: 'playback:sync',
        code: room.code,
        hostSecret: secret,
        nowPlaying,
        consumedTrackId,
      });
    },
    [room, sendWs]
  );

  const updateSettings = useCallback(
    (settings: Partial<RoomSettings>) => {
      if (!room) return;
      setRoom((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          settings: {
            ...prev.settings,
            ...settings,
          },
        };
      });
      const secret = hostSecretRef.current ?? getHostSecrets()[room.code];
      if (!secret) return;
      sendWs({
        type: 'room:settings',
        code: room.code,
        hostSecret: secret,
        settings,
      });
    },
    [room, sendWs]
  );

  const sendReaction = useCallback(
    (label: string, sender = 'Guest') => {
      if (!room) return;
      sendWs({
        type: 'reaction:send',
        code: room.code,
        label,
        sender,
      });
    },
    [room, sendWs]
  );

  return {
    clientId: clientIdRef.current,
    room,
    isHost,
    isConnected,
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
  };
}
