export type CuratedGenreId =
  | 'bollywood-punjabi'
  | 'hiphop-rnb'
  | 'edm-house'
  | 'pop-throwbacks';

export type GenreId = CuratedGenreId | 'custom' | (string & {});

export type DeckId = 'A' | 'B';

export interface TrackItem {
  id: string;
  youtubeId: string;
  title: string;
  artist: string;
  genre: GenreId;
  hookStartSec: number;
  hookEndSec: number;
  durationSec: number;
  bpm?: number;
  thumbnailUrl: string;
  addedBy: string;
  addedAt: number;
  votes: number;
  voterIds: string[];
  isCustom?: boolean;
}

export interface CrateDefinition {
  id: CuratedGenreId;
  name: string;
  subtitle: string;
  eraNote: string;
  coverImage: string;
  tracks: TrackItem[];
}

export interface UserCustomCrate {
  id: string;
  ownerId: string;
  name: string;
  coverImage: string;
  tracks: TrackItem[];
  createdAt: number;
  updatedAt: number;
}

export interface NowPlayingState {
  activeDeck: DeckId;
  track: TrackItem | null;
  nextTrack: TrackItem | null;
  isPlaying: boolean;
  currentTimeSec: number;
  crossfading: boolean;
  updatedAt: number;
}

export interface RoomSettings {
  hookOnlyMode: boolean;
  autoDjEnabled: boolean;
  crossfadeSec: number;
  guestRequestsLocked: boolean;
  activeGenre: GenreId;
}

export interface ReactionBurst {
  id: string;
  label: string;
  sender: string;
  createdAt: number;
}

export interface PartyRoomState {
  code: string;
  createdAt: number;
  settings: RoomSettings;
  nowPlaying: NowPlayingState;
  queue: TrackItem[];
  customCrate: TrackItem[];
  history: TrackItem[];
  connectedCount: number;
}

export interface DeckRuntime {
  deckId: DeckId;
  track: TrackItem | null;
  isReady: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  errorMsg: string | null;
}

export interface UserProfile {
  clientId: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  updatedAt: number;
  roomCode?: string;
  email?: string | null;
  isAuthenticated?: boolean;
}

export interface CloudRoomState {
  ownerId: string;
  roomCode: string;
  settings: RoomSettings;
  queue: TrackItem[];
  deckAPlaylist: TrackItem[];
  deckBPlaylist: TrackItem[];
  updatedAt: number;
}

export interface SavedPlaylist {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  tracks: TrackItem[];
  createdAt: number;
  updatedAt: number;
}
