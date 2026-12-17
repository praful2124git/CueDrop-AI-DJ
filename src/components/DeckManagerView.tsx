import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Disc3,
  Link2,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import { CURATED_CRATES } from '../data/curatedCrates';
import type { DeckId, DeckRuntime, SavedPlaylist, TrackItem } from '../types/dj';
import { extractYouTubeIdClient, formatSeconds } from '../utils/time';

interface DeckManagerViewProps {
  activeDeck: DeckId;
  focusedDeck: 'both' | DeckId;
  onChangeFocusedDeck: (mode: 'both' | DeckId) => void;
  deckA: DeckRuntime;
  deckB: DeckRuntime;
  deckAPlaylist: TrackItem[];
  deckBPlaylist: TrackItem[];
  savedPlaylists: SavedPlaylist[];
  addedByName: string;
  onTogglePlay: (deckId: DeckId) => void;
  onJumpToHook: (deckId: DeckId) => void;
  onCueTrack: (deckId: DeckId, track: TrackItem, autoPlay?: boolean) => void;
  onAddTrackToDeck: (deckId: DeckId, track: TrackItem) => void;
  onRemoveTrackFromDeck: (deckId: DeckId, trackId: string) => void;
  onMoveTrackInDeck: (deckId: DeckId, index: number, direction: -1 | 1) => void;
  onUpdateDeckTrackHook: (
    deckId: DeckId,
    trackId: string,
    hookStartSec: number,
    hookEndSec: number
  ) => void;
  onReplaceDeckPlaylist: (deckId: DeckId, tracks: TrackItem[]) => void;
  onSaveDeckAsPlaylist: (deckId: DeckId, name: string) => Promise<void>;
  onToast: (msg: string) => void;
}

interface SingleDeckStudioProps {
  deckId: DeckId;
  runtime: DeckRuntime;
  isActiveDeck: boolean;
  playlist: TrackItem[];
  savedPlaylists: SavedPlaylist[];
  addedByName: string;
  onTogglePlay: () => void;
  onJumpToHook: () => void;
  onCueTrack: (track: TrackItem, autoPlay?: boolean) => void;
  onAddTrack: (track: TrackItem) => void;
  onRemoveTrack: (trackId: string) => void;
  onMoveTrack: (index: number, direction: -1 | 1) => void;
  onUpdateHook: (trackId: string, hookStartSec: number, hookEndSec: number) => void;
  onReplacePlaylist: (tracks: TrackItem[]) => void;
  onSaveAsPlaylist: (name: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const SingleDeckStudio: React.FC<SingleDeckStudioProps> = ({
  deckId,
  runtime,
  isActiveDeck,
  playlist,
  savedPlaylists,
  addedByName,
  onTogglePlay,
  onJumpToHook,
  onCueTrack,
  onAddTrack,
  onRemoveTrack,
  onMoveTrack,
  onUpdateHook,
  onReplacePlaylist,
  onSaveAsPlaylist,
  onToast,
}) => {
  const [ytUrl, setYtUrl] = useState('');
  const [hookStart, setHookStart] = useState(40);
  const [hookEnd, setHookEnd] = useState(85);
  const [adding, setAdding] = useState(false);

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editStart, setEditStart] = useState(0);
  const [editEnd, setEditEnd] = useState(45);

  const [saveName, setSaveName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ytId = extractYouTubeIdClient(ytUrl);
    if (!ytId) {
      onToast('Paste a valid YouTube link or video ID.');
      return;
    }
    setAdding(true);
    try {
      const res = await fetch(
        `/api/youtube-meta?url=${encodeURIComponent(ytUrl.trim())}`
      );
      const meta = res.ok
        ? ((await res.json()) as {
            youtubeId: string;
            title: string;
            artist: string;
            thumbnailUrl: string;
          })
        : {
            youtubeId: ytId,
            title: `Track (${ytId})`,
            artist: addedByName,
            thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
          };

      const safeStart = Math.max(0, Math.floor(hookStart));
      const safeEnd = Math.max(safeStart + 10, Math.floor(hookEnd));

      const item: TrackItem = {
        id: `deck${deckId.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        youtubeId: meta.youtubeId,
        title: meta.title,
        artist: meta.artist,
        genre: 'custom',
        hookStartSec: safeStart,
        hookEndSec: safeEnd,
        durationSec: Math.max(safeEnd + 15, 220),
        bpm: 124,
        thumbnailUrl: meta.thumbnailUrl,
        addedBy: addedByName,
        addedAt: Date.now(),
        votes: 0,
        voterIds: [],
        isCustom: true,
      };
      onAddTrack(item);
      setYtUrl('');
      onToast(`Added "${meta.title}" to Deck ${deckId}`);
    } finally {
      setAdding(false);
    }
  };

  const handleLoadPreset = (value: string) => {
    if (!value) return;
    const [kind, id] = value.split(':');
    if (kind === 'crate') {
      const crate = CURATED_CRATES.find((c) => c.id === id);
      if (crate) {
        const cloned = crate.tracks.map((t, i) => ({
          ...t,
          id: `deck${deckId.toLowerCase()}-${t.id}-${Date.now()}-${i}`,
          addedAt: Date.now() + i,
        }));
        onReplacePlaylist(cloned);
        if (cloned[0]) onCueTrack(cloned[0], false);
        onToast(`Loaded "${crate.name}" into Deck ${deckId}`);
      }
    } else if (kind === 'saved') {
      const pl = savedPlaylists.find((p) => p.id === id);
      if (pl) {
        const cloned = pl.tracks.map((t, i) => ({
          ...t,
          id: `deck${deckId.toLowerCase()}-${Date.now()}-${i}`,
          addedAt: Date.now() + i,
        }));
        onReplacePlaylist(cloned);
        if (cloned[0]) onCueTrack(cloned[0], false);
        onToast(`Loaded saved set "${pl.name}" into Deck ${deckId}`);
      }
    }
  };

  const totalHookSec = playlist.reduce(
    (sum, t) => sum + Math.max(10, t.hookEndSec - t.hookStartSec),
    0
  );

  return (
    <section
      aria-label={`Deck ${deckId} Studio`}
      className={`rounded-xl border p-5 shadow-[0_20px_50px_rgba(0,0,0,0.7)] ${
        isActiveDeck
          ? 'border-[#C87D4B]/60 bg-gradient-to-b from-[#12100C] to-[#080705]'
          : 'border-[#C87D4B]/22 bg-gradient-to-b from-[#0C0B08] to-[#060504]'
      }`}
    >
      {/* Header & Deck Transport */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C87D4B]/18 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              Deck {deckId} Studio
            </h3>
            <span className="text-[#B0947E]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-tabular text-xs font-medium text-[#E6A972]">
              {isActiveDeck && runtime.isPlaying
                ? 'ON AIR'
                : isActiveDeck
                ? 'ACTIVE STANDBY'
                : 'CUE DECK'}
            </span>
          </div>
          <p className="mt-0.5 font-mono-tabular text-xs text-[#B0947E]">
            {playlist.length} tracks · {formatSeconds(totalHookSec)} hook runtime
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!runtime.track}
            onClick={onTogglePlay}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
              runtime.isPlaying
                ? 'bg-[#C24B3A] text-[#FAF6EC]'
                : 'bg-[#C87D4B] text-[#050505] hover:bg-[#E6A972]'
            }`}
          >
            {runtime.isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Play Deck {deckId}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!runtime.track}
            onClick={onJumpToHook}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C87D4B]/30 bg-[#12100C] px-3 py-2 text-xs font-medium text-[#FAF6EC] hover:border-[#C87D4B] cursor-pointer disabled:opacity-40"
          >
            <Scissors className="h-3.5 w-3.5 text-[#E6A972]" />
            <span>Cue Hook</span>
          </button>
        </div>
      </div>

      {/* Currently Loaded Track on Deck */}
      <div className="mt-4 rounded-lg border border-[#C87D4B]/20 bg-[#050505] p-3.5">
        <p className="font-mono-tabular text-[10px] tracking-widest text-[#B0947E] mb-2">
          LOADED ON PLATTER {deckId}
        </p>
        {runtime.track ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={runtime.track.thumbnailUrl}
                alt={runtime.track.title}
                referrerPolicy="no-referrer"
                className="h-12 w-12 rounded-full object-cover border border-[#C87D4B]/60 shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-[#FAF6EC] truncate">
                  {runtime.track.title}
                </p>
                <p className="text-xs text-[#B0947E] truncate">
                  {runtime.track.artist}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-tabular text-[#E6A972]">
                    {formatSeconds(runtime.currentTime)} / Hook{' '}
                    {formatSeconds(runtime.track.hookStartSec)}–
                    {formatSeconds(runtime.track.hookEndSec)}
                  </span>
                </p>
              </div>
            </div>
            <span className="font-mono-tabular text-xs text-[#E6A972] shrink-0">
              {runtime.volume}% Vol
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-[#B0947E] py-1">
            <Disc3 className="h-4 w-4 text-[#C87D4B]" />
            <span>No track loaded on Deck {deckId} yet</span>
          </div>
        )}
      </div>

      {/* Load Crate / Saved Playlist + Save Deck Playlist Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
        <select
          aria-label={`Load crate or saved playlist into Deck ${deckId}`}
          defaultValue=""
          onChange={(e) => {
            handleLoadPreset(e.target.value);
            e.target.value = '';
          }}
          className="rounded-lg border border-[#C87D4B]/28 bg-[#050505] px-3 py-2 text-xs text-[#FAF6EC] focus:border-[#C87D4B] focus:outline-none cursor-pointer"
        >
          <option value="" disabled>
            Load crate or saved set into Deck {deckId}...
          </option>
          <optgroup label="Curated Crates">
            {CURATED_CRATES.map((c) => (
              <option key={c.id} value={`crate:${c.id}`}>
                {c.name} ({c.tracks.length} hooks)
              </option>
            ))}
          </optgroup>
          {savedPlaylists.length > 0 && (
            <optgroup label="Your Saved Playlists">
              {savedPlaylists.map((pl) => (
                <option key={pl.id} value={`saved:${pl.id}`}>
                  {pl.name} ({pl.tracks.length} tracks)
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <button
          type="button"
          onClick={() => setShowSaveInput((v) => !v)}
          disabled={playlist.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#C87D4B]/38 bg-[#12100C] px-3 py-2 text-xs font-medium text-[#E6A972] hover:border-[#C87D4B] transition-colors cursor-pointer disabled:opacity-40"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          <span>Save Deck {deckId} List</span>
        </button>
      </div>

      {showSaveInput && (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#C87D4B]/35 bg-[#050505] p-2.5">
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder={`Deck ${deckId} Setlist name...`}
            maxLength={60}
            className="flex-1 rounded border border-[#C87D4B]/25 bg-[#12100C] px-2.5 py-1.5 text-xs text-[#FAF6EC] focus:border-[#C87D4B] focus:outline-none"
          />
          <button
            type="button"
            onClick={async () => {
              const name = saveName.trim() || `Deck ${deckId} Mix`;
              await onSaveAsPlaylist(name);
              setSaveName('');
              setShowSaveInput(false);
            }}
            className="rounded bg-[#C87D4B] px-3 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#E6A972] cursor-pointer"
          >
            Save
          </button>
        </div>
      )}

      {/* Quick Add YouTube Link Directly to This Deck */}
      <form
        onSubmit={handleQuickAdd}
        className="mt-4 rounded-lg border border-[#C87D4B]/18 bg-[#050505] p-3 space-y-2.5"
      >
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Link2 className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#B0947E]" />
            <input
              type="text"
              value={ytUrl}
              onChange={(e) => setYtUrl(e.target.value)}
              placeholder={`Paste YouTube link to add to Deck ${deckId}...`}
              className="w-full rounded-md border border-[#C87D4B]/22 bg-[#12100C] pl-8 pr-3 py-1.5 text-xs text-[#FAF6EC] placeholder:text-[#B0947E]/60 focus:border-[#C87D4B] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center gap-1 rounded-md bg-[#C87D4B] px-3 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#E6A972] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{adding ? 'Adding' : `Add to ${deckId}`}</span>
          </button>
        </div>

        <div className="flex items-center gap-4 text-[11px] text-[#B0947E]">
          <label className="flex items-center gap-1.5">
            <span>Hook Start (s):</span>
            <input
              type="number"
              min={0}
              value={hookStart}
              onChange={(e) => setHookStart(Math.max(0, Number(e.target.value)))}
              className="font-mono-tabular w-14 rounded border border-[#C87D4B]/22 bg-[#12100C] px-1.5 py-0.5 text-xs text-[#FAF6EC]"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span>End (s):</span>
            <input
              type="number"
              min={hookStart + 10}
              value={hookEnd}
              onChange={(e) =>
                setHookEnd(Math.max(hookStart + 10, Number(e.target.value)))
              }
              className="font-mono-tabular w-14 rounded border border-[#C87D4B]/22 bg-[#12100C] px-1.5 py-0.5 text-xs text-[#FAF6EC]"
            />
          </label>
        </div>
      </form>

      {/* Deck Tracklist */}
      <div className="mt-4 divide-y divide-[rgba(200, 125, 75,0.1)] max-h-[420px] overflow-y-auto pr-1">
        {playlist.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#B0947E]">
            Deck {deckId}&apos;s playlist is empty. Load a crate above or paste a YouTube link.
          </div>
        ) : (
          playlist.map((track, idx) => {
            const isLoaded = runtime.track?.youtubeId === track.youtubeId;
            const isEditing = editingTrackId === track.id;
            return (
              <div
                key={track.id}
                className={`py-2.5 px-2 rounded-lg transition-colors ${
                  isLoaded ? 'bg-[#C87D4B]/12' : 'hover:bg-[#16130D]'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="font-mono-tabular w-5 text-[11px] text-[#B0947E] shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="h-9 w-12 rounded object-cover border border-[#C87D4B]/25 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#FAF6EC] truncate">
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#B0947E] truncate">
                        {track.artist}
                        <span className="mx-1" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-tabular text-[#E6A972]">
                          {formatSeconds(track.hookStartSec)}–
                          {formatSeconds(track.hookEndSec)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCueTrack(track, true)}
                      title={`Play on Deck ${deckId}`}
                      className="rounded border border-[#C87D4B]/45 bg-[#C87D4B]/15 px-2 py-1 text-[11px] font-semibold text-[#E6A972] hover:bg-[#C87D4B] hover:text-[#050505] cursor-pointer"
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => onCueTrack(track, false)}
                      title={`Cue on Deck ${deckId}`}
                      className="rounded border border-[#C87D4B]/20 bg-[#12100C] px-2 py-1 text-[11px] text-[#FAF6EC] hover:border-[#C87D4B]/70 cursor-pointer"
                    >
                      Cue
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) {
                          setEditingTrackId(null);
                        } else {
                          setEditingTrackId(track.id);
                          setEditStart(track.hookStartSec);
                          setEditEnd(track.hookEndSec);
                        }
                      }}
                      title="Edit hook timestamps"
                      className="rounded border border-[#C87D4B]/20 bg-[#12100C] p-1 text-[#B0947E] hover:text-[#E6A972] cursor-pointer"
                    >
                      <Scissors className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveTrack(idx, -1)}
                      aria-label="Move up"
                      className="rounded border border-[#C87D4B]/15 bg-[#050505] p-1 text-[#B0947E] hover:text-[#FAF6EC] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === playlist.length - 1}
                      onClick={() => onMoveTrack(idx, 1)}
                      aria-label="Move down"
                      className="rounded border border-[#C87D4B]/15 bg-[#050505] p-1 text-[#B0947E] hover:text-[#FAF6EC] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveTrack(track.id)}
                      aria-label={`Remove ${track.title}`}
                      className="rounded border border-[#C87D4B]/15 bg-[#050505] p-1 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-[#050505] p-2 text-[11px] text-[#B0947E]">
                    <label className="flex items-center gap-1">
                      <span>Start (s):</span>
                      <input
                        type="number"
                        min={0}
                        value={editStart}
                        onChange={(e) => setEditStart(Math.max(0, Number(e.target.value)))}
                        className="font-mono-tabular w-14 rounded border border-[#C87D4B]/30 bg-[#12100C] px-1.5 py-0.5 text-xs text-[#FAF6EC]"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>End (s):</span>
                      <input
                        type="number"
                        min={editStart + 10}
                        value={editEnd}
                        onChange={(e) =>
                          setEditEnd(Math.max(editStart + 10, Number(e.target.value)))
                        }
                        className="font-mono-tabular w-14 rounded border border-[#C87D4B]/30 bg-[#12100C] px-1.5 py-0.5 text-xs text-[#FAF6EC]"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateHook(
                          track.id,
                          editStart,
                          Math.max(editStart + 10, editEnd)
                        );
                        setEditingTrackId(null);
                        onToast('Hook timestamps updated');
                      }}
                      className="rounded bg-[#C87D4B] px-2.5 py-1 text-[11px] font-semibold text-[#050505] cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};

export const DeckManagerView: React.FC<DeckManagerViewProps> = ({
  activeDeck,
  focusedDeck,
  onChangeFocusedDeck,
  deckA,
  deckB,
  deckAPlaylist,
  deckBPlaylist,
  savedPlaylists,
  addedByName,
  onTogglePlay,
  onJumpToHook,
  onCueTrack,
  onAddTrackToDeck,
  onRemoveTrackFromDeck,
  onMoveTrackInDeck,
  onUpdateDeckTrackHook,
  onReplaceDeckPlaylist,
  onSaveDeckAsPlaylist,
  onToast,
}) => {
  return (
    <div className="space-y-5">
      {/* Studio Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#C87D4B]/25 bg-[#0B0A08] px-5 py-3.5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#FAF6EC]">
            Independent Deck Studios
          </h2>
          <p className="text-xs text-[#B0947E]">
            Manage separate playlists, custom YouTube hooks, and cue order for Deck A and Deck B
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#C87D4B]/25 bg-[#050505] p-1 text-xs font-medium">
          {(
            [
              { id: 'both', label: 'Split A & B' },
              { id: 'A', label: 'Deck A Only' },
              { id: 'B', label: 'Deck B Only' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeFocusedDeck(opt.id)}
              className={`rounded-md px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                focusedDeck === opt.id
                  ? 'bg-[#C87D4B] font-semibold text-[#050505]'
                  : 'text-[#B0947E] hover:text-[#FAF6EC]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`grid gap-6 ${
          focusedDeck === 'both' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(focusedDeck === 'both' || focusedDeck === 'A') && (
          <SingleDeckStudio
            deckId="A"
            runtime={deckA}
            isActiveDeck={activeDeck === 'A'}
            playlist={deckAPlaylist}
            savedPlaylists={savedPlaylists}
            addedByName={addedByName}
            onTogglePlay={() => onTogglePlay('A')}
            onJumpToHook={() => onJumpToHook('A')}
            onCueTrack={(track, play) => onCueTrack('A', track, play)}
            onAddTrack={(track) => onAddTrackToDeck('A', track)}
            onRemoveTrack={(id) => onRemoveTrackFromDeck('A', id)}
            onMoveTrack={(idx, dir) => onMoveTrackInDeck('A', idx, dir)}
            onUpdateHook={(id, s, e) => onUpdateDeckTrackHook('A', id, s, e)}
            onReplacePlaylist={(tracks) => onReplaceDeckPlaylist('A', tracks)}
            onSaveAsPlaylist={(name) => onSaveDeckAsPlaylist('A', name)}
            onToast={onToast}
          />
        )}

        {(focusedDeck === 'both' || focusedDeck === 'B') && (
          <SingleDeckStudio
            deckId="B"
            runtime={deckB}
            isActiveDeck={activeDeck === 'B'}
            playlist={deckBPlaylist}
            savedPlaylists={savedPlaylists}
            addedByName={addedByName}
            onTogglePlay={() => onTogglePlay('B')}
            onJumpToHook={() => onJumpToHook('B')}
            onCueTrack={(track, play) => onCueTrack('B', track, play)}
            onAddTrack={(track) => onAddTrackToDeck('B', track)}
            onRemoveTrack={(id) => onRemoveTrackFromDeck('B', id)}
            onMoveTrack={(idx, dir) => onMoveTrackInDeck('B', idx, dir)}
            onUpdateHook={(id, s, e) => onUpdateDeckTrackHook('B', id, s, e)}
            onReplacePlaylist={(tracks) => onReplaceDeckPlaylist('B', tracks)}
            onSaveAsPlaylist={(name) => onSaveDeckAsPlaylist('B', name)}
            onToast={onToast}
          />
        )}
      </div>
    </div>
  );
};
