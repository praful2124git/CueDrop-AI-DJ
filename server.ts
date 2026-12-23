import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { CURATED_CRATES, ytThumb } from './src/data/curatedCrates.ts';
import type {
  GenreId,
  NowPlayingState,
  PartyRoomState,
  RoomSettings,
  SavedPlaylist,
  TrackItem,
  UserCustomCrate,
  UserProfile,
} from './src/types/dj.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, '.data');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

interface StoredRoom extends PartyRoomState {
  hostSecret: string;
}

const profiles = new Map<string, UserProfile>();
const playlistsByOwner = new Map<string, SavedPlaylist[]>();
const customCratesByOwner = new Map<string, UserCustomCrate[]>();

const rooms = new Map<string, StoredRoom>();
const roomSockets = new Map<string, Set<WebSocket>>();
const socketToRoom = new WeakMap<WebSocket, { code: string; clientId: string }>();

function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const code = String(num).padStart(4, '0');
  return rooms.has(code) ? generateRoomCode() : code;
}

function generateSecret(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function createInitialTracks(genre: GenreId): TrackItem[] {
  const crate =
    CURATED_CRATES.find((c) => c.id === genre) ?? CURATED_CRATES[0];
  return crate.tracks.map((t, idx) => ({
    ...t,
    id: `${t.id}-${Date.now()}-${idx}`,
    addedAt: Date.now() + idx,
    votes: 0,
    voterIds: [],
  }));
}

function createRoomRecord(
  requestedCode?: string,
  initialGenre: GenreId = 'bollywood-punjabi'
): StoredRoom {
  const code =
    requestedCode && /^\d{4}$/.test(requestedCode)
      ? requestedCode
      : generateRoomCode();
  const tracks = createInitialTracks(initialGenre);
  const firstTrack = tracks[0] ?? null;
  const remaining = tracks.slice(1);

  const room: StoredRoom = {
    code,
    hostSecret: generateSecret(),
    createdAt: Date.now(),
    settings: {
      hookOnlyMode: true,
      autoDjEnabled: true,
      crossfadeSec: 5,
      guestRequestsLocked: false,
      activeGenre: initialGenre,
    },
    nowPlaying: {
      activeDeck: 'A',
      track: firstTrack,
      nextTrack: remaining[0] ?? null,
      isPlaying: false,
      currentTimeSec: firstTrack ? firstTrack.hookStartSec : 0,
      crossfading: false,
      updatedAt: Date.now(),
    },
    queue: remaining,
    customCrate: [],
    history: [],
    connectedCount: 0,
  };
  rooms.set(code, room);
  persistRoomsNow();
  return room;
}

function sanitizeRoom(room: StoredRoom): PartyRoomState {
  const { hostSecret: _ignored, ...publicRoom } = room;
  const sockets = roomSockets.get(room.code);
  return {
    ...publicRoom,
    connectedCount: sockets ? sockets.size : 0,
  };
}

function sortQueue(queue: TrackItem[]): TrackItem[] {
  return [...queue].sort((a, b) => b.votes - a.votes);
}

function persistRoomsNow(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const serialized: Record<string, StoredRoom> = {};
    for (const [code, room] of rooms.entries()) {
      serialized[code] = room;
    }
    fs.writeFileSync(ROOMS_FILE, JSON.stringify(serialized, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist rooms:', err);
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistRoomsNow();
  }, 400);
}

const REMOVED_TRACK_YOUTUBE_IDS = new Set(['GJMB6ihX_bs', 'vTIIMJ9IBhw']);

function stripRemovedTracks(tracks: TrackItem[] | undefined): TrackItem[] {
  if (!Array.isArray(tracks)) return [];
  return tracks.filter((t) => !REMOVED_TRACK_YOUTUBE_IDS.has(t.youtubeId));
}

function loadPersistedRooms(): void {
  try {
    if (!fs.existsSync(ROOMS_FILE)) return;
    const raw = fs.readFileSync(ROOMS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StoredRoom>;
    let changed = false;
    for (const [code, room] of Object.entries(parsed)) {
      if (room && room.code) {
        const cleanQueue = stripRemovedTracks(room.queue);
        const cleanCustom = stripRemovedTracks(room.customCrate);
        const cleanHistory = stripRemovedTracks(room.history);
        const currentTrack =
          room.nowPlaying?.track &&
          REMOVED_TRACK_YOUTUBE_IDS.has(room.nowPlaying.track.youtubeId)
            ? cleanQueue[0] ?? null
            : room.nowPlaying?.track ?? null;
        const nextTrack = cleanQueue[0] ?? null;

        if (
          cleanQueue.length !== (room.queue?.length ?? 0) ||
          cleanCustom.length !== (room.customCrate?.length ?? 0) ||
          cleanHistory.length !== (room.history?.length ?? 0) ||
          currentTrack !== room.nowPlaying?.track ||
          nextTrack?.id !== room.nowPlaying?.nextTrack?.id
        ) {
          changed = true;
        }

        rooms.set(code, {
          ...room,
          queue: cleanQueue,
          customCrate: cleanCustom,
          history: cleanHistory,
          nowPlaying: {
            ...room.nowPlaying,
            track: currentTrack,
            nextTrack,
          },
          connectedCount: 0,
        });
      }
    }
    if (changed) {
      persistRoomsNow();
    }
  } catch (err) {
    console.error('Failed to load rooms:', err);
  }
}

let usersPersistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistUsers(): void {
  if (usersPersistTimer) clearTimeout(usersPersistTimer);
  usersPersistTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload = {
        profiles: Object.fromEntries(profiles.entries()),
        playlists: Object.fromEntries(playlistsByOwner.entries()),
        customCrates: Object.fromEntries(customCratesByOwner.entries()),
      };
      fs.writeFileSync(USERS_FILE, JSON.stringify(payload, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to persist user data:', err);
    }
  }, 300);
}

function loadPersistedUsers(): void {
  try {
    if (!fs.existsSync(USERS_FILE)) return;
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      profiles?: Record<string, UserProfile>;
      playlists?: Record<string, SavedPlaylist[]>;
      customCrates?: Record<string, UserCustomCrate[]>;
    };
    if (parsed.profiles) {
      for (const [id, prof] of Object.entries(parsed.profiles)) {
        if (prof && prof.clientId) profiles.set(id, prof);
      }
    }
    if (parsed.playlists) {
      for (const [id, list] of Object.entries(parsed.playlists)) {
        if (Array.isArray(list)) playlistsByOwner.set(id, list);
      }
    }
    if (parsed.customCrates) {
      for (const [id, crates] of Object.entries(parsed.customCrates)) {
        if (Array.isArray(crates)) customCratesByOwner.set(id, crates);
      }
    }
  } catch (err) {
    console.error('Failed to load user data:', err);
  }
}

function isValidClientId(id: string): boolean {
  return /^[A-Za-z0-9_-]{4,64}$/.test(id);
}

function isValidAvatarUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/images/') && !url.includes('..')) {
    return /^\/src\/assets\/images\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(url);
  }
  if (url.length > 350000) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url);
}

function isValidCrateCoverUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/images/') && !url.includes('..')) {
    return /^\/src\/assets\/images\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(url);
  }
  if (url.startsWith('/assets/aistudio/') && !url.includes('..')) {
    return /^\/assets\/aistudio\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(url);
  }
  if (/^https:\/\/i\.ytimg\.com\/vi\/[A-Za-z0-9_-]{11}\/[A-Za-z0-9_.-]+\.jpg$/.test(url)) {
    return true;
  }
  if (url.length > 350000) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url);
}

export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(normalized);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes('youtube.com')) {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
        parts[1] &&
        /^[A-Za-z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    // Fallback regex scan
    const match = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
    if (match?.[1]) return match[1];
  }
  return null;
}

function broadcastToRoom(code: string, payload: unknown): void {
  const clients = roomSockets.get(code);
  if (!clients) return;
  const serialized = JSON.stringify(payload);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastRoomState(room: StoredRoom): void {
  broadcastToRoom(room.code, {
    type: 'room:state',
    room: sanitizeRoom(room),
  });
}

loadPersistedRooms();
loadPersistedUsers();

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

function sanitizeRestoredQueue(rawQueue: unknown): TrackItem[] | null {
  if (!Array.isArray(rawQueue)) return null;
  const result: TrackItem[] = [];
  for (let i = 0; i < Math.min(50, rawQueue.length); i++) {
    const item = rawQueue[i] as Partial<TrackItem> | null;
    if (!item || typeof item !== 'object') continue;
    const ytId = extractYouTubeId(String(item.youtubeId ?? ''));
    if (!ytId || REMOVED_TRACK_YOUTUBE_IDS.has(ytId)) continue;
    const hookStart = Math.max(0, Math.floor(Number(item.hookStartSec ?? 35)));
    const hookEnd = Math.max(
      hookStart + 10,
      Math.floor(Number(item.hookEndSec ?? hookStart + 45))
    );
    const duration = Math.max(
      hookEnd + 10,
      Math.floor(Number(item.durationSec ?? 220))
    );
    result.push({
      id:
        String(item.id || `r-${Date.now()}-${i}`)
          .replace(/[^A-Za-z0-9_-]/g, '')
          .slice(0, 64) || `r-${Date.now()}-${i}`,
      youtubeId: ytId,
      title: String(item.title || `Track ${ytId}`).trim().slice(0, 120),
      artist: String(item.artist || 'Party Track').trim().slice(0, 80),
      genre: (String(item.genre || 'custom').slice(0, 64) || 'custom') as GenreId,
      hookStartSec: hookStart,
      hookEndSec: hookEnd,
      durationSec: duration,
      bpm: Number.isFinite(Number(item.bpm)) ? Math.round(Number(item.bpm)) : 120,
      thumbnailUrl: String(item.thumbnailUrl || ytThumb(ytId)).slice(0, 300),
      addedBy: String(item.addedBy || 'Host').trim().slice(0, 40),
      addedAt: Number.isFinite(Number(item.addedAt)) ? Number(item.addedAt) : Date.now(),
      votes: 0,
      voterIds: [],
      isCustom: Boolean(item.isCustom),
    });
  }
  return result;
}

app.post('/api/rooms', (req, res) => {
  const body = (req.body ?? {}) as {
    genre?: GenreId;
    preferredCode?: string;
    restoreState?: {
      settings?: Partial<RoomSettings>;
      queue?: Partial<TrackItem>[];
    };
  };
  const genre: GenreId = body.genre ?? 'bollywood-punjabi';
  const code = body.preferredCode?.toUpperCase().trim();
  if (code && rooms.has(code)) {
    const existing = rooms.get(code)!;
    res.json({ room: sanitizeRoom(existing), hostSecret: existing.hostSecret });
    return;
  }
  const created = createRoomRecord(code, genre);
  if (body.restoreState && typeof body.restoreState === 'object') {
    const rs = body.restoreState.settings;
    if (rs && typeof rs === 'object') {
      const nextFade = Number(rs.crossfadeSec);
      created.settings = {
        hookOnlyMode:
          typeof rs.hookOnlyMode === 'boolean'
            ? rs.hookOnlyMode
            : created.settings.hookOnlyMode,
        autoDjEnabled:
          typeof rs.autoDjEnabled === 'boolean'
            ? rs.autoDjEnabled
            : created.settings.autoDjEnabled,
        crossfadeSec: Number.isFinite(nextFade)
          ? Math.max(1, Math.min(15, Math.round(nextFade)))
          : created.settings.crossfadeSec,
        guestRequestsLocked:
          typeof rs.guestRequestsLocked === 'boolean'
            ? rs.guestRequestsLocked
            : created.settings.guestRequestsLocked,
        activeGenre:
          typeof rs.activeGenre === 'string' && rs.activeGenre.trim()
            ? (rs.activeGenre.trim().slice(0, 64) as GenreId)
            : created.settings.activeGenre,
      };
    }
    const restoredQueue = sanitizeRestoredQueue(body.restoreState.queue);
    if (restoredQueue && restoredQueue.length > 0) {
      created.queue = restoredQueue;
      created.nowPlaying = {
        ...created.nowPlaying,
        nextTrack: restoredQueue[0] ?? null,
        updatedAt: Date.now(),
      };
    }
    persistRoomsNow();
  }
  res.status(201).json({
    room: sanitizeRoom(created),
    hostSecret: created.hostSecret,
  });
});

app.get('/api/rooms/:code', (req, res) => {
  const code = req.params.code.toUpperCase().trim();
  let room = rooms.get(code);
  if (!room) {
    res.status(404).json({ error: 'Party room not found' });
    return;
  }
  res.json({ room: sanitizeRoom(room) });
});

function parseDurationTextToSec(text: string): number {
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p.replace(/[^\d]/g, '')))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 210;
}

function cleanVideoTitleAndArtist(rawTitle: string, rawAuthor: string): { title: string; artist: string } {
  let title = rawTitle.trim();
  let artist = rawAuthor.replace(/\s*-\s*Topic$/i, '').replace(/\s*VEVO$/i, '').trim() || 'Party Track';

  if (title.includes(' - ')) {
    const [maybeArtist, ...rest] = title.split(' - ');
    const joinedRest = rest.join(' - ').trim();
    if (maybeArtist.trim().length > 1 && joinedRest.length > 1) {
      artist = maybeArtist.trim();
      title = joinedRest;
    }
  }
  title = title
    .replace(/\s*\((Official|Music|Lyric|Audio|Video|Full Song|4K)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*(Official|Video|Audio|4K)[^\]]*\]/gi, '')
    .trim();

  return { title: title || rawTitle.trim(), artist };
}

function estimateHookWindow(params: {
  youtubeId: string;
  title?: string;
  durationSec?: number;
  heatPeakSec?: number | null;
  chapterHookSec?: number | null;
}): {
  hookStartSec: number;
  hookEndSec: number;
  durationSec: number;
  hookSource: string;
  bpm: number;
} {
  const curatedMatch = CURATED_CRATES.flatMap((c) => c.tracks).find(
    (t) => t.youtubeId === params.youtubeId
  );
  if (curatedMatch) {
    return {
      hookStartSec: curatedMatch.hookStartSec,
      hookEndSec: curatedMatch.hookEndSec,
      durationSec: curatedMatch.durationSec,
      hookSource: 'Curated DJ cue',
      bpm: curatedMatch.bpm || 122,
    };
  }

  const dur = Math.max(30, Math.min(900, Math.round(params.durationSec || 215)));
  const lowerTitle = (params.title || '').toLowerCase();
  const isEdmOrRemix = /(remix|mix|dj|edm|house|club|drop|trap|bass|techno|mashup)/i.test(lowerTitle);
  const isHipHop = /(rap|hip\s*hop|freestyle|drill|cypher)/i.test(lowerTitle);
  const bpm = isEdmOrRemix ? 128 : isHipHop ? 98 : 118;

  const hookLength = dur < 75 ? Math.max(15, dur - 12) : dur < 130 ? 32 : 44;

  if (
    typeof params.chapterHookSec === 'number' &&
    Number.isFinite(params.chapterHookSec) &&
    params.chapterHookSec >= 5 &&
    params.chapterHookSec < dur - 15
  ) {
    const start = Math.round(params.chapterHookSec);
    const end = Math.min(dur - 4, start + hookLength);
    return {
      hookStartSec: start,
      hookEndSec: Math.max(start + 12, end),
      durationSec: dur,
      hookSource: 'Video chapter cue',
      bpm,
    };
  }

  if (
    typeof params.heatPeakSec === 'number' &&
    Number.isFinite(params.heatPeakSec) &&
    params.heatPeakSec >= 10 &&
    params.heatPeakSec < dur - 12
  ) {
    // Start 4s before the Most Replayed spike so vocals/build drop cleanly into the hook
    const start = Math.max(8, Math.round(params.heatPeakSec - 4));
    const end = Math.min(dur - 4, start + hookLength);
    return {
      hookStartSec: start,
      hookEndSec: Math.max(start + 12, end),
      durationSec: dur,
      hookSource: 'YouTube Most Replayed peak',
      bpm,
    };
  }

  // Phrase-proportional fallback based on song structure & tempo
  if (dur <= 75) {
    const start = Math.min(10, Math.floor(dur * 0.14));
    const end = Math.max(start + 12, dur - 4);
    return {
      hookStartSec: start,
      hookEndSec: end,
      durationSec: dur,
      hookSource: 'Auto short-edit cue',
      bpm,
    };
  }

  const ratio = isEdmOrRemix ? 0.27 : isHipHop ? 0.23 : 0.24;
  const rawStart = Math.round(dur * ratio);
  const start = Math.max(24, Math.min(Math.max(24, dur - hookLength - 8), rawStart));
  const end = Math.min(dur - 6, start + hookLength);
  return {
    hookStartSec: start,
    hookEndSec: Math.max(start + 15, end),
    durationSec: dur,
    hookSource: 'Smart chorus structure model',
    bpm,
  };
}

async function analyzeYouTubeWatchPage(youtubeId: string): Promise<{
  durationSec: number | null;
  heatPeakSec: number | null;
  chapterHookSec: number | null;
}> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3800);
    const res = await fetch(`https://www.youtube.com/watch?v=${youtubeId}`, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return { durationSec: null, heatPeakSec: null, chapterHookSec: null };
    const html = await res.text();

    let durationSec: number | null = null;
    const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
    if (lenMatch?.[1]) {
      durationSec = Number(lenMatch[1]);
    }

    // Parse Most Replayed heatMarkers if present
    let heatPeakSec: number | null = null;
    const markerRegex =
      /"timeRangeStartMillis"\s*:\s*(\d+)[^}]*?"intensityScoreNormalized"\s*:\s*([0-9.]+)/g;
    let bestScore = -1;
    let m: RegExpExecArray | null;
    const minSec = 14;
    const maxSec = durationSec ? Math.max(30, durationSec - 22) : 260;

    while ((m = markerRegex.exec(html)) !== null) {
      const sec = Number(m[1]) / 1000;
      const score = Number(m[2]);
      if (sec >= minSec && sec <= maxSec && score > bestScore) {
        bestScore = score;
        heatPeakSec = sec;
      }
    }

    // Parse chapter markers matching hook/chorus/drop keywords
    let chapterHookSec: number | null = null;
    const chapterRegex =
      /"chapterRenderer"\s*:\s*\{"title"\s*:\s*\{"simpleText"\s*:\s*"([^"]+)"\}[^}]*?"timeRangeStartMillis"\s*:\s*(\d+)/g;
    let cm: RegExpExecArray | null;
    while ((cm = chapterRegex.exec(html)) !== null) {
      const label = cm[1].toLowerCase();
      const sec = Number(cm[2]) / 1000;
      if (
        /(chorus|hook|drop|refrain|main|beat|climax|peak)/i.test(label) &&
        sec >= 8 &&
        sec <= maxSec
      ) {
        chapterHookSec = sec;
        break;
      }
    }

    return { durationSec, heatPeakSec, chapterHookSec };
  } catch {
    return { durationSec: null, heatPeakSec: null, chapterHookSec: null };
  }
}

app.get('/api/youtube-search', async (req, res) => {
  const query = String(req.query.q ?? '').trim();
  if (query.length < 2) {
    res.json({ results: [] });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4800);
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${query} song`
    )}`;
    const response = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      res.json({ results: [] });
      return;
    }

    const html = await response.text();
    const marker = 'var ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) {
      res.json({ results: [] });
      return;
    }
    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx === -1) {
      res.json({ results: [] });
      return;
    }

    const data = JSON.parse(html.slice(jsonStart, endIdx)) as unknown;
    const results: Array<{
      youtubeId: string;
      title: string;
      artist: string;
      thumbnailUrl: string;
      durationSec: number;
      hookStartSec: number;
      hookEndSec: number;
      hookSource: string;
      bpm: number;
    }> = [];
    const seen = new Set<string>();

    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object' || results.length >= 8) return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
        const vr = obj.videoRenderer as {
          videoId?: string;
          title?: { runs?: Array<{ text?: string }>; simpleText?: string };
          ownerText?: { runs?: Array<{ text?: string }> };
          longBylineText?: { runs?: Array<{ text?: string }> };
          lengthText?: { simpleText?: string };
        };
        const vid = vr.videoId;
        const lengthText = vr.lengthText?.simpleText || '';
        if (vid && /^[A-Za-z0-9_-]{11}$/.test(vid) && !seen.has(vid) && lengthText) {
          const durationSec = parseDurationTextToSec(lengthText);
          // Filter out multi-hour compilations/live streams > 12 min
          if (durationSec >= 25 && durationSec <= 720) {
            seen.add(vid);
            const rawTitle =
              vr.title?.runs?.map((r) => r.text || '').join('') ||
              vr.title?.simpleText ||
              `Track (${vid})`;
            const rawAuthor =
              vr.ownerText?.runs?.[0]?.text ||
              vr.longBylineText?.runs?.[0]?.text ||
              'YouTube Music';
            const cleaned = cleanVideoTitleAndArtist(rawTitle, rawAuthor);
            const hook = estimateHookWindow({
              youtubeId: vid,
              title: rawTitle,
              durationSec,
            });
            results.push({
              youtubeId: vid,
              title: cleaned.title,
              artist: cleaned.artist,
              thumbnailUrl: ytThumb(vid),
              durationSec: hook.durationSec,
              hookStartSec: hook.hookStartSec,
              hookEndSec: hook.hookEndSec,
              hookSource: hook.hookSource,
              bpm: hook.bpm,
            });
          }
        }
      }
      for (const val of Object.values(obj)) {
        if (results.length >= 8) break;
        if (val && typeof val === 'object') walk(val);
      }
    };

    walk(data);
    res.json({ results });
  } catch {
    res.json({ results: [] });
  }
});

app.get('/api/youtube-meta', async (req, res) => {
  const rawUrl = String(req.query.url ?? '').trim();
  const youtubeId = extractYouTubeId(rawUrl);
  if (!youtubeId) {
    res.status(400).json({ error: 'Invalid YouTube URL or video ID' });
    return;
  }

  const fallbackMeta = {
    youtubeId,
    title: `YouTube Track (${youtubeId})`,
    artist: 'Custom Drop',
    thumbnailUrl: ytThumb(youtubeId),
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${youtubeId}`
    )}&format=json`;

    const [oembedResult, watchAnalysis] = await Promise.all([
      fetch(oembedUrl, { signal: controller.signal }).catch(() => null),
      analyzeYouTubeWatchPage(youtubeId),
    ]);
    clearTimeout(timeout);

    let title = fallbackMeta.title;
    let artist = fallbackMeta.artist;
    let thumbnailUrl = fallbackMeta.thumbnailUrl;

    if (oembedResult && oembedResult.ok) {
      const data = (await oembedResult.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      const cleaned = cleanVideoTitleAndArtist(
        data.title?.trim() || fallbackMeta.title,
        data.author_name?.trim() || fallbackMeta.artist
      );
      title = cleaned.title;
      artist = cleaned.artist;
      thumbnailUrl = data.thumbnail_url || fallbackMeta.thumbnailUrl;
    }

    const hook = estimateHookWindow({
      youtubeId,
      title,
      durationSec: watchAnalysis.durationSec ?? undefined,
      heatPeakSec: watchAnalysis.heatPeakSec,
      chapterHookSec: watchAnalysis.chapterHookSec,
    });

    res.json({
      youtubeId,
      title,
      artist,
      thumbnailUrl,
      durationSec: hook.durationSec,
      hookStartSec: hook.hookStartSec,
      hookEndSec: hook.hookEndSec,
      hookSource: hook.hookSource,
      bpm: hook.bpm,
    });
  } catch {
    const hook = estimateHookWindow({ youtubeId });
    res.json({
      ...fallbackMeta,
      ...hook,
    });
  }
});

// User Profile & Saved Playlists API
app.get('/api/profiles/:clientId', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const existing = profiles.get(clientId) ?? {
    clientId,
    displayName: 'Selector DJ',
    bio: 'Spinning peak hooks and party anthems on CueDrop.',
    avatarUrl: '/src/assets/images/crate_bollywood_vinyl_1797463089691.jpg',
    updatedAt: Date.now(),
  };
  const userPlaylists = playlistsByOwner.get(clientId) ?? [];
  const userCustomCrates = customCratesByOwner.get(clientId) ?? [];
  res.json({
    profile: existing,
    playlists: userPlaylists,
    customCrates: userCustomCrates,
  });
});

app.put('/api/profiles/:clientId', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const body = (req.body ?? {}) as {
    displayName?: string;
    bio?: string;
    avatarUrl?: string;
  };
  const displayName = String(body.displayName ?? '').trim().slice(0, 40);
  if (!displayName) {
    res.status(400).json({ error: 'Display name is required' });
    return;
  }
  const bio = String(body.bio ?? '').trim().slice(0, 180);
  const avatarUrl = String(body.avatarUrl ?? '').trim();
  if (!isValidAvatarUrl(avatarUrl)) {
    res.status(400).json({ error: 'Avatar must be a PNG, JPEG, WebP, or GIF image under 250KB' });
    return;
  }
  const updated: UserProfile = {
    clientId,
    displayName,
    bio,
    avatarUrl,
    updatedAt: Date.now(),
  };
  profiles.set(clientId, updated);
  schedulePersistUsers();
  res.json({ profile: updated });
});

app.post('/api/profiles/:clientId/playlists', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const body = (req.body ?? {}) as {
    name?: string;
    description?: string;
    tracks?: Partial<TrackItem>[];
  };
  const name = String(body.name ?? '').trim().slice(0, 60);
  if (!name) {
    res.status(400).json({ error: 'Playlist name is required' });
    return;
  }
  const rawTracks = Array.isArray(body.tracks) ? body.tracks.slice(0, 50) : [];
  if (rawTracks.length === 0) {
    res.status(400).json({ error: 'Include at least one track to save a playlist' });
    return;
  }

  const sanitizedTracks: TrackItem[] = rawTracks
    .map((t, idx): TrackItem | null => {
      const ytId = extractYouTubeId(String(t.youtubeId ?? ''));
      if (!ytId) return null;
      const hookStart = Math.max(0, Math.floor(Number(t.hookStartSec ?? 35)));
      const hookEnd = Math.max(hookStart + 10, Math.floor(Number(t.hookEndSec ?? hookStart + 45)));
      return {
        id: `pl-${Date.now()}-${idx}`,
        youtubeId: ytId,
        title: String(t.title || `Track ${ytId}`).slice(0, 120),
        artist: String(t.artist || 'Party Track').slice(0, 80),
        genre: (t.genre as GenreId) || 'custom',
        hookStartSec: hookStart,
        hookEndSec: hookEnd,
        durationSec: Math.max(hookEnd + 10, Math.floor(Number(t.durationSec ?? 220))),
        bpm: Number(t.bpm) || 120,
        thumbnailUrl: ytThumb(ytId),
        addedBy: String(t.addedBy || 'Host').slice(0, 40),
        addedAt: Date.now(),
        votes: 0,
        voterIds: [],
        isCustom: Boolean(t.isCustom),
      };
    })
    .filter((t): t is TrackItem => t !== null);

  if (sanitizedTracks.length === 0) {
    res.status(400).json({ error: 'No valid YouTube tracks provided' });
    return;
  }

  const now = Date.now();
  const created: SavedPlaylist = {
    id: `plist-${now}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId: clientId,
    name,
    description: String(body.description ?? '').trim().slice(0, 160),
    tracks: sanitizedTracks,
    createdAt: now,
    updatedAt: now,
  };

  const existing = playlistsByOwner.get(clientId) ?? [];
  playlistsByOwner.set(clientId, [created, ...existing].slice(0, 40));
  schedulePersistUsers();
  res.status(201).json({ playlist: created });
});

app.put('/api/profiles/:clientId/playlists/:playlistId', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  const playlistId = String(req.params.playlistId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const list = playlistsByOwner.get(clientId) ?? [];
  const idx = list.findIndex((p) => p.id === playlistId);
  if (idx === -1) {
    res.status(404).json({ error: 'Saved playlist not found' });
    return;
  }
  const body = (req.body ?? {}) as { name?: string; description?: string };
  const nextName = String(body.name ?? list[idx].name).trim().slice(0, 60);
  if (!nextName) {
    res.status(400).json({ error: 'Playlist name cannot be empty' });
    return;
  }
  const updated: SavedPlaylist = {
    ...list[idx],
    name: nextName,
    description:
      body.description !== undefined
        ? String(body.description).trim().slice(0, 160)
        : list[idx].description,
    updatedAt: Date.now(),
  };
  list[idx] = updated;
  playlistsByOwner.set(clientId, list);
  schedulePersistUsers();
  res.json({ playlist: updated });
});

app.delete('/api/profiles/:clientId/playlists/:playlistId', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  const playlistId = String(req.params.playlistId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const list = playlistsByOwner.get(clientId) ?? [];
  const nextList = list.filter((p) => p.id !== playlistId);
  playlistsByOwner.set(clientId, nextList);
  schedulePersistUsers();
  res.json({ ok: true });
});

function sanitizeCustomCrateTrack(
  rawTrack: Partial<TrackItem>,
  crateId: string
): TrackItem | null {
  const ytId = extractYouTubeId(String(rawTrack.youtubeId ?? ''));
  if (!ytId) return null;
  const hookStart = Math.max(0, Math.floor(Number(rawTrack.hookStartSec ?? 40)));
  const hookEnd = Math.max(
    hookStart + 10,
    Math.floor(Number(rawTrack.hookEndSec ?? hookStart + 45))
  );
  return {
    id: `uc-${Date.now()}-${ytId}-${Math.random().toString(36).slice(2, 5)}`,
    youtubeId: ytId,
    title: String(rawTrack.title || `Track ${ytId}`).slice(0, 120),
    artist: String(rawTrack.artist || 'Custom Artist').slice(0, 80),
    genre: crateId,
    hookStartSec: hookStart,
    hookEndSec: hookEnd,
    durationSec: Math.max(hookEnd + 10, Math.floor(Number(rawTrack.durationSec ?? 220))),
    bpm: Number(rawTrack.bpm) || 124,
    thumbnailUrl: rawTrack.thumbnailUrl || ytThumb(ytId),
    addedBy: String(rawTrack.addedBy || 'Host').slice(0, 40),
    addedAt: Date.now(),
    votes: 0,
    voterIds: [],
    isCustom: true,
  };
}

app.post('/api/profiles/:clientId/crates', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const body = (req.body ?? {}) as {
    name?: string;
    coverImage?: string;
    track?: Partial<TrackItem>;
  };
  const name = String(body.name ?? '').trim().slice(0, 60);
  if (!name) {
    res.status(400).json({ error: 'Crate name is required' });
    return;
  }
  const coverImage = String(body.coverImage ?? '').trim();
  if (!isValidCrateCoverUrl(coverImage)) {
    res.status(400).json({
      error: 'Crate cover image must be a valid image under 250KB',
    });
    return;
  }

  const now = Date.now();
  const crateId = `ucrate-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const initialTrack = body.track
    ? sanitizeCustomCrateTrack(body.track, crateId)
    : null;

  if (body.track && !initialTrack) {
    res.status(400).json({ error: 'Valid YouTube track is required' });
    return;
  }

  const resolvedCover =
    coverImage ||
    initialTrack?.thumbnailUrl ||
    '/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png';

  const created: UserCustomCrate = {
    id: crateId,
    ownerId: clientId,
    name,
    coverImage: resolvedCover,
    tracks: initialTrack ? [initialTrack] : [],
    createdAt: now,
    updatedAt: now,
  };

  const existing = customCratesByOwner.get(clientId) ?? [];
  customCratesByOwner.set(clientId, [...existing, created].slice(0, 40));
  schedulePersistUsers();
  res.status(201).json({ crate: created });
});

app.post('/api/profiles/:clientId/crates/:crateId/tracks', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  const crateId = String(req.params.crateId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const list = customCratesByOwner.get(clientId) ?? [];
  const idx = list.findIndex((c) => c.id === crateId);
  if (idx === -1) {
    res.status(404).json({ error: 'Custom crate not found' });
    return;
  }
  const body = (req.body ?? {}) as { track?: Partial<TrackItem> };
  const sanitized = body.track
    ? sanitizeCustomCrateTrack(body.track, crateId)
    : null;
  if (!sanitized) {
    res.status(400).json({ error: 'Valid YouTube track is required' });
    return;
  }

  const currentTracks = list[idx].tracks;
  const existingTrackIdx = currentTracks.findIndex(
    (t) => t.youtubeId === sanitized.youtubeId
  );
  const nextTracks =
    existingTrackIdx > -1
      ? currentTracks.map((t, i) => (i === existingTrackIdx ? sanitized : t))
      : [...currentTracks, sanitized];

  const updated: UserCustomCrate = {
    ...list[idx],
    tracks: nextTracks,
    updatedAt: Date.now(),
  };
  list[idx] = updated;
  customCratesByOwner.set(clientId, list);
  schedulePersistUsers();
  res.json({ crate: updated });
});

app.delete('/api/profiles/:clientId/crates/:crateId', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  const crateId = String(req.params.crateId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const list = customCratesByOwner.get(clientId) ?? [];
  customCratesByOwner.set(
    clientId,
    list.filter((c) => c.id !== crateId)
  );
  schedulePersistUsers();
  res.json({ ok: true });
});

app.delete('/api/profiles/:clientId/crates/:crateId/tracks/:trackId', (req, res) => {
  const clientId = String(req.params.clientId ?? '').trim();
  const crateId = String(req.params.crateId ?? '').trim();
  const trackId = String(req.params.trackId ?? '').trim();
  if (!isValidClientId(clientId)) {
    res.status(400).json({ error: 'Invalid profile identifier' });
    return;
  }
  const list = customCratesByOwner.get(clientId) ?? [];
  const idx = list.findIndex((c) => c.id === crateId);
  if (idx === -1) {
    res.status(404).json({ error: 'Custom crate not found' });
    return;
  }
  const updated: UserCustomCrate = {
    ...list[idx],
    tracks: list[idx].tracks.filter((t) => t.id !== trackId),
    updatedAt: Date.now(),
  };
  list[idx] = updated;
  customCratesByOwner.set(clientId, list);
  schedulePersistUsers();
  res.json({ crate: updated });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        code?: string;
        clientId?: string;
        hostSecret?: string;
        track?: Partial<TrackItem>;
        tracks?: TrackItem[];
        trackId?: string;
        orderedIds?: string[];
        delta?: number;
        playNext?: boolean;
        replaceQueue?: boolean;
        nowPlaying?: Partial<NowPlayingState>;
        consumedTrackId?: string;
        settings?: Partial<RoomSettings>;
        label?: string;
        sender?: string;
        claimHost?: boolean;
      };

      const code = (msg.code ?? '').toUpperCase().trim();
      if (!code) return;

      if (msg.type === 'room:join') {
        let room = rooms.get(code);
        if (!room) {
          room = createRoomRecord(code);
          if (msg.claimHost && msg.hostSecret) {
            room.hostSecret = msg.hostSecret;
            persistRoomsNow();
          }
        }
        const prev = socketToRoom.get(ws);
        if (prev && prev.code !== code) {
          roomSockets.get(prev.code)?.delete(ws);
        }
        if (!roomSockets.has(code)) {
          roomSockets.set(code, new Set());
        }
        roomSockets.get(code)!.add(ws);
        socketToRoom.set(ws, { code, clientId: msg.clientId || 'guest' });
        if (msg.claimHost && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'room:host-granted',
              code: room.code,
              hostSecret: room.hostSecret,
            })
          );
        }
        broadcastRoomState(room);
        return;
      }

      const room = rooms.get(code);
      if (!room) return;

      const isHost = Boolean(msg.hostSecret && msg.hostSecret === room.hostSecret);

      if (msg.type === 'queue:add' && msg.track) {
        if (room.settings.guestRequestsLocked && !isHost) {
          ws.send(
            JSON.stringify({
              type: 'room:error',
              error: 'Host has locked new guest requests right now.',
            })
          );
          return;
        }
        const ytId = extractYouTubeId(msg.track.youtubeId || '');
        if (!ytId) return;

        const hookStart = Math.max(0, Math.floor(Number(msg.track.hookStartSec ?? 35)));
        const hookEnd = Math.max(
          hookStart + 10,
          Math.floor(Number(msg.track.hookEndSec ?? hookStart + 45))
        );
        const duration = Math.max(
          hookEnd + 10,
          Math.floor(Number(msg.track.durationSec ?? 220))
        );

        const newTrack: TrackItem = {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          youtubeId: ytId,
          title: String(msg.track.title || `Track ${ytId}`).slice(0, 120),
          artist: String(msg.track.artist || 'Party Guest').slice(0, 80),
          genre: (msg.track.genre as GenreId) || 'custom',
          hookStartSec: hookStart,
          hookEndSec: hookEnd,
          durationSec: duration,
          bpm: Number(msg.track.bpm) || 120,
          thumbnailUrl: msg.track.thumbnailUrl || ytThumb(ytId),
          addedBy: String(msg.track.addedBy || 'Guest').slice(0, 40),
          addedAt: Date.now(),
          votes: 0,
          voterIds: [],
          isCustom: Boolean(msg.track.isCustom),
        };

        if (msg.playNext && isHost) {
          room.queue.unshift({ ...newTrack, votes: 999 });
        } else {
          // Always append newly added tracks (including Custom Hooks) to the end of the queue;
          // songs only move up when votes/weights are added or via drag-and-drop.
          room.queue.push(newTrack);
        }
        room.nowPlaying.nextTrack = room.queue[0] ?? null;
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'queue:vote' && msg.trackId && msg.clientId) {
        const idx = room.queue.findIndex((t) => t.id === msg.trackId);
        if (idx === -1) return;
        const target = room.queue[idx];
        const hasVoted = target.voterIds.includes(msg.clientId);
        const nextVoters = hasVoted
          ? target.voterIds.filter((id) => id !== msg.clientId)
          : [...target.voterIds, msg.clientId];
        const extraWeight = Math.max(0, target.votes - target.voterIds.length);
        room.queue[idx] = {
          ...target,
          voterIds: nextVoters,
          votes: nextVoters.length + extraWeight,
        };
        room.queue = sortQueue(room.queue);
        room.nowPlaying.nextTrack = room.queue[0] ?? null;
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'queue:weight' && msg.trackId && isHost) {
        const idx = room.queue.findIndex((t) => t.id === msg.trackId);
        if (idx === -1) return;
        const target = room.queue[idx];
        const delta = Number(msg.delta) || 1;
        room.queue[idx] = {
          ...target,
          votes: Math.max(0, target.votes + delta),
        };
        room.queue = sortQueue(room.queue);
        room.nowPlaying.nextTrack = room.queue[0] ?? null;
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'queue:reorder' && Array.isArray(msg.orderedIds) && isHost) {
        const byId = new Map(room.queue.map((t) => [t.id, t]));
        const reordered: TrackItem[] = [];
        const seen = new Set<string>();
        for (const id of msg.orderedIds) {
          const item = byId.get(id);
          if (item && !seen.has(id)) {
            reordered.push(item);
            seen.add(id);
          }
        }
        for (const item of room.queue) {
          if (!seen.has(item.id)) {
            reordered.push(item);
          }
        }
        room.queue = reordered;
        room.nowPlaying.nextTrack = room.queue[0] ?? null;
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'queue:remove' && msg.trackId && isHost) {
        room.queue = room.queue.filter((t) => t.id !== msg.trackId);
        room.nowPlaying.nextTrack = room.queue[0] ?? null;
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'queue:promote' && msg.trackId && isHost) {
        const idx = room.queue.findIndex((t) => t.id === msg.trackId);
        if (idx > -1) {
          const [picked] = room.queue.splice(idx, 1);
          const maxVotes = room.queue.reduce((m, t) => Math.max(m, t.votes), 0);
          room.queue.unshift({ ...picked, votes: Math.max(picked.votes, maxVotes + 1) });
          room.nowPlaying.nextTrack = room.queue[0] ?? null;
          schedulePersist();
          broadcastRoomState(room);
        }
        return;
      }

      if (msg.type === 'queue:load-crate' && Array.isArray(msg.tracks) && isHost) {
        const prepared = msg.tracks.map((t, i) => ({
          ...t,
          id: `${t.id}-${Date.now()}-${i}`,
          addedAt: Date.now() + i,
          votes: 0,
          voterIds: [],
        }));
        room.queue = msg.replaceQueue ? prepared : [...room.queue, ...prepared];
        room.nowPlaying.nextTrack = room.queue[0] ?? null;
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'crate:add-custom' && msg.track) {
        const ytId = extractYouTubeId(msg.track.youtubeId || '');
        if (!ytId) return;
        const hookStart = Math.max(0, Math.floor(Number(msg.track.hookStartSec ?? 35)));
        const hookEnd = Math.max(
          hookStart + 10,
          Math.floor(Number(msg.track.hookEndSec ?? hookStart + 45))
        );
        const customItem: TrackItem = {
          id: `custom-${ytId}`,
          youtubeId: ytId,
          title: String(msg.track.title || `Track ${ytId}`).slice(0, 120),
          artist: String(msg.track.artist || 'Custom Artist').slice(0, 80),
          genre: 'custom',
          hookStartSec: hookStart,
          hookEndSec: hookEnd,
          durationSec: Math.max(hookEnd + 10, Math.floor(Number(msg.track.durationSec ?? 220))),
          bpm: Number(msg.track.bpm) || 124,
          thumbnailUrl: msg.track.thumbnailUrl || ytThumb(ytId),
          addedBy: String(msg.track.addedBy || 'Host').slice(0, 40),
          addedAt: Date.now(),
          votes: 0,
          voterIds: [],
          isCustom: true,
        };
        const existingIdx = room.customCrate.findIndex((t) => t.youtubeId === ytId);
        if (existingIdx > -1) {
          room.customCrate[existingIdx] = customItem;
        } else {
          room.customCrate.unshift(customItem);
        }
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'crate:remove-custom' && msg.trackId) {
        room.customCrate = room.customCrate.filter(
          (t) => t.id !== msg.trackId && t.youtubeId !== msg.trackId
        );
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'playback:sync' && isHost && msg.nowPlaying) {
        const prevTrack = room.nowPlaying.track;
        if (msg.consumedTrackId) {
          room.queue = room.queue.filter((t) => t.id !== msg.consumedTrackId);
        }
        if (
          prevTrack &&
          msg.nowPlaying.track &&
          prevTrack.id !== msg.nowPlaying.track.id
        ) {
          room.history = [prevTrack, ...room.history].slice(0, 20);
        }
        room.nowPlaying = {
          ...room.nowPlaying,
          ...msg.nowPlaying,
          nextTrack: room.queue[0] ?? null,
          updatedAt: Date.now(),
        };
        schedulePersist();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:settings' && isHost && msg.settings) {
        room.settings = {
          ...room.settings,
          ...msg.settings,
        };
        persistRoomsNow();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'reaction:send' && msg.label) {
        broadcastToRoom(code, {
          type: 'reaction:burst',
          reaction: {
            id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            label: String(msg.label).slice(0, 24),
            sender: String(msg.sender || 'Guest').slice(0, 24),
            createdAt: Date.now(),
          },
        });
      }
    } catch (err) {
      console.error('WS message error:', err);
    }
  });

  ws.on('close', () => {
    const info = socketToRoom.get(ws);
    if (info) {
      const set = roomSockets.get(info.code);
      if (set) {
        set.delete(ws);
        const room = rooms.get(info.code);
        if (room) broadcastRoomState(room);
      }
    }
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CueDrop server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
