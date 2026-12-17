import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  Disc,
  GripVertical,
  Link2,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Scissors,
  Send,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { CURATED_CRATES } from '../data/curatedCrates';
import type {
  DeckId,
  DeckRuntime,
  GenreId,
  PartyRoomState,
  TrackItem,
  UserCustomCrate,
} from '../types/dj';
import { extractYouTubeIdClient, formatSeconds } from '../utils/time';

interface MobileConsoleViewProps {
  room: PartyRoomState;
  clientId: string;
  activeDeck: DeckId;
  deckA: DeckRuntime;
  deckB: DeckRuntime;
  deckAPlaylist: TrackItem[];
  deckBPlaylist: TrackItem[];
  userCustomCrates: UserCustomCrate[];
  secondsUntilMix: number;
  deletedTrackIds: string[];
  deletedCrateIds: string[];
  addedByName: string;
  onTogglePlay: (deckId: DeckId) => void;
  onJumpToHook: (deckId: DeckId) => void;
  onMixNow: () => void;
  onToggleHookOnly: () => void;
  onToggleAutoDj: () => void;
  onChangeCrossfadeSec: (sec: number) => void;
  onVoteTrack: (trackId: string) => void;
  onAddWeight: (trackId: string, delta?: number) => void;
  onReorderQueue: (orderedIds: string[]) => void;
  onRemoveQueueTrack: (trackId: string) => void;
  onAddTrackToQueue: (track: Partial<TrackItem>) => void;
  onPlayTrackNow: (track: TrackItem, consumedId?: string) => void;
  onLoadCrate: (genre: GenreId, tracks: TrackItem[]) => void;
  onDeleteCrateTrack: (track: TrackItem, crateId: string) => void;
  onDeleteCrate: (crateId: string) => void;
  onRestoreCrates: () => void;
  onCueDeckTrack: (deckId: DeckId, track: TrackItem, autoPlay?: boolean) => void;
  onSendQueueToDeck: (deckId: DeckId, track: TrackItem) => void;
  onRemoveDeckTrack: (deckId: DeckId, trackId: string) => void;
  onOpenAddHook: () => void;
  onToast: (msg: string) => void;
}

type MobileSubTab = 'queue' | 'crates' | 'decks';

export const MobileConsoleView: React.FC<MobileConsoleViewProps> = ({
  room,
  clientId,
  activeDeck,
  deckA,
  deckB,
  deckAPlaylist,
  deckBPlaylist,
  userCustomCrates,
  secondsUntilMix,
  deletedTrackIds,
  deletedCrateIds,
  addedByName,
  onTogglePlay,
  onJumpToHook,
  onMixNow,
  onToggleHookOnly,
  onToggleAutoDj,
  onChangeCrossfadeSec,
  onVoteTrack,
  onAddWeight,
  onReorderQueue,
  onRemoveQueueTrack,
  onAddTrackToQueue,
  onPlayTrackNow,
  onLoadCrate,
  onDeleteCrateTrack,
  onDeleteCrate,
  onRestoreCrates,
  onCueDeckTrack,
  onSendQueueToDeck,
  onRemoveDeckTrack,
  onOpenAddHook,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<MobileSubTab>('queue');
  const [selectedCrateId, setSelectedCrateId] = useState<string>(
    room.settings.activeGenre
  );
  const [selectedDeckTab, setSelectedDeckTab] = useState<DeckId>(activeDeck);
  const [quickUrl, setQuickUrl] = useState('');
  const [submittingUrl, setSubmittingUrl] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const activeRuntime = activeDeck === 'A' ? deckA : deckB;
  const activeTrack = activeRuntime.track;
  const duration = Math.max(
    1,
    activeRuntime.duration || activeTrack?.durationSec || 200
  );
  const pct = activeTrack
    ? Math.min(100, Math.max(0, (activeRuntime.currentTime / duration) * 100))
    : 0;

  const allCrates = useMemo(
    () => [
      ...CURATED_CRATES.filter((c) => !deletedCrateIds.includes(c.id)).map((c) => ({
        id: c.id as string,
        name: c.name,
        tracks: c.tracks.filter((t) => !deletedTrackIds.includes(t.id)),
      })),
      ...userCustomCrates.map((c) => ({
        id: c.id,
        name: c.name,
        tracks: c.tracks,
      })),
    ],
    [deletedCrateIds, deletedTrackIds, userCustomCrates]
  );

  const selectedCrate =
    allCrates.find((c) => c.id === selectedCrateId) ?? allCrates[0];
  const activeCrate = selectedCrate?.tracks ?? [];

  const deckList = selectedDeckTab === 'A' ? deckAPlaylist : deckBPlaylist;

  const handleQuickQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickUrl.trim();
    if (!trimmed) return;
    const ytId = extractYouTubeIdClient(trimmed);
    setSubmittingUrl(true);
    try {
      let meta: {
        youtubeId: string;
        title: string;
        artist: string;
        thumbnailUrl: string;
        durationSec?: number;
        hookStartSec?: number;
        hookEndSec?: number;
        bpm?: number;
      } | null = null;

      if (ytId) {
        const res = await fetch(
          `/api/youtube-meta?url=${encodeURIComponent(trimmed)}`
        );
        meta = res.ok
          ? await res.json()
          : {
              youtubeId: ytId,
              title: `Track (${ytId})`,
              artist: addedByName,
              thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            };
      } else {
        const res = await fetch(
          `/api/youtube-search?q=${encodeURIComponent(trimmed)}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<NonNullable<typeof meta>>;
          };
          meta = data.results?.[0] ?? null;
        }
      }

      if (!meta) {
        onToast('No matching YouTube song found.');
        return;
      }

      onAddTrackToQueue({
        youtubeId: meta.youtubeId,
        title: meta.title,
        artist: meta.artist,
        thumbnailUrl: meta.thumbnailUrl,
        durationSec: meta.durationSec ?? 215,
        hookStartSec: meta.hookStartSec ?? 40,
        hookEndSec: meta.hookEndSec ?? 84,
        bpm: meta.bpm ?? 120,
        addedBy: addedByName,
        genre: 'custom',
        isCustom: true,
      });
      setQuickUrl('');
      onToast(`Queued "${meta.title}"`);
    } finally {
      setSubmittingUrl(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md space-y-4 pb-8">
      {/* Compact Black & Gold Mobile Vinyl Player */}
      <section className="rounded-2xl border border-[#C87D4B]/35 bg-gradient-to-b from-[#12100C] to-[#070605] p-4 shadow-[0_18px_45px_rgba(0,0,0,0.75)]">
        <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#B0947E] mb-3">
          <span className="text-[#E6A972] font-semibold">
            DECK {activeDeck} · ROOM {room.code}
          </span>
          <span>
            {activeRuntime.isPlaying
              ? room.settings.autoDjEnabled
                ? `Mix in ${secondsUntilMix}s`
                : 'Spinning'
              : 'Standby'}
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="relative h-16 w-16 shrink-0 rounded-full border-2 border-[#C87D4B]/80 bg-[#050505] p-0.5 shadow-lg">
            <img
              src={
                activeTrack?.thumbnailUrl ||
                '/assets/aistudio/image_2f6e878a.png'
              }
              alt={activeTrack?.title || 'CueDrop Vinyl'}
              referrerPolicy="no-referrer"
              className={`h-full w-full rounded-full object-cover ${
                activeRuntime.isPlaying
                  ? 'animate-vinyl-spin'
                  : 'animate-vinyl-paused'
              }`}
            />
            <div className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#C87D4B] bg-[#050505]" />
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold text-[#FAF6EC] truncate">
              {activeTrack ? activeTrack.title : 'Ready to Spin'}
            </h2>
            <p className="text-xs text-[#B0947E] truncate">
              {activeTrack ? activeTrack.artist : 'Choose a crate or track below'}
            </p>
            {activeTrack && (
              <p className="mt-0.5 font-mono-tabular text-[11px] text-[#E6A972]">
                {formatSeconds(activeRuntime.currentTime)} · Hook{' '}
                {formatSeconds(activeTrack.hookStartSec)}–
                {formatSeconds(activeTrack.hookEndSec)}
              </p>
            )}
          </div>
        </div>

        {/* Minimal OLED Progress Line */}
        <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1C1811]">
          <div
            className="h-full bg-gradient-to-r from-[#C87D4B] to-[#E6A972] transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Primary Mobile Transport Controls */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!activeTrack}
            onClick={() => onTogglePlay(activeDeck)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
              activeRuntime.isPlaying
                ? 'bg-[#C24B3A] text-[#FAF6EC]'
                : 'bg-[#C87D4B] text-[#050505] hover:bg-[#E6A972]'
            }`}
          >
            {activeRuntime.isPlaying ? (
              <>
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!activeTrack}
            onClick={() => onJumpToHook(activeDeck)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C87D4B]/30 bg-[#0B0A08] py-2.5 text-xs font-medium text-[#FAF6EC] hover:border-[#C87D4B] cursor-pointer disabled:opacity-40"
          >
            <Scissors className="h-3.5 w-3.5 text-[#E6A972]" />
            <span>Cue</span>
          </button>

          <button
            type="button"
            onClick={onMixNow}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C87D4B]/30 bg-[#0B0A08] py-2.5 text-xs font-medium text-[#FAF6EC] hover:border-[#C87D4B] cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5 text-[#E6A972]" />
            <span>Mix Next</span>
          </button>
        </div>

        {/* Compact Toggles */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#C87D4B]/15 pt-3 text-[11px]">
          <button
            type="button"
            onClick={onToggleHookOnly}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium cursor-pointer ${
              room.settings.hookOnlyMode
                ? 'border-[#C87D4B]/70 bg-[#1B160D] text-[#E6A972]'
                : 'border-[#C87D4B]/15 bg-[#050505] text-[#B0947E]'
            }`}
          >
            <Scissors className="h-3 w-3" />
            <span>Hook-Only</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoDj}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium cursor-pointer ${
              room.settings.autoDjEnabled
                ? 'border-[#C87D4B]/70 bg-[#1B160D] text-[#E6A972]'
                : 'border-[#C87D4B]/15 bg-[#050505] text-[#B0947E]'
            }`}
          >
            <Repeat className="h-3 w-3" />
            <span>Auto-DJ</span>
          </button>

          <div className="flex items-center gap-1 rounded-lg border border-[#C87D4B]/20 bg-[#050505] p-0.5">
            {[3, 5, 8].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChangeCrossfadeSec(sec)}
                className={`font-mono-tabular rounded px-2 py-1 text-[10px] cursor-pointer ${
                  room.settings.crossfadeSec === sec
                    ? 'bg-[#C87D4B] font-bold text-[#050505]'
                    : 'text-[#B0947E]'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Clean 3-Tab Mobile Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#C87D4B]/25 bg-[#0B0A08] p-1 text-xs font-medium">
        {(
          [
            { id: 'queue', label: `Queue (${room.queue.length})` },
            { id: 'crates', label: 'Crates' },
            { id: 'decks', label: 'Decks A/B' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-lg py-2 transition-colors cursor-pointer ${
              subTab === t.id
                ? 'bg-[#C87D4B] font-semibold text-[#050505]'
                : 'text-[#B0947E] hover:text-[#FAF6EC]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Mobile Queue Tab */}
      {subTab === 'queue' && (
        <section className="rounded-2xl border border-[#C87D4B]/22 bg-[#0B0A08] p-4 space-y-3">
          <form onSubmit={handleQuickQueue} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#B0947E]" />
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="Song name or YouTube link..."
                className="w-full rounded-xl border border-[#C87D4B]/25 bg-[#050505] pl-8 pr-3 py-2 text-xs text-[#FAF6EC] placeholder:text-[#B0947E]/60 focus:border-[#C87D4B] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submittingUrl}
              title="Search & add song to queue"
              className="inline-flex items-center gap-1 rounded-xl bg-[#C87D4B] px-3 py-2 text-xs font-semibold text-[#050505] cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>

          <div className="divide-y divide-[rgba(200, 125, 75,0.1)]">
            {room.queue.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#B0947E]">
                Queue is empty. Load a crate or search a song above.
              </p>
            ) : (
              room.queue.map((track, idx) => {
                const voted = track.voterIds.includes(clientId);
                const nextDeck: DeckId = activeDeck === 'A' ? 'B' : 'A';
                const isDragging = draggedId === track.id;
                const isDropTarget = dragOverId === track.id && draggedId !== track.id;
                return (
                  <div
                    key={track.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedId(track.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (!draggedId) return;
                      e.preventDefault();
                      if (dragOverId !== track.id) setDragOverId(track.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedId && draggedId !== track.id) {
                        const ids = room.queue.map((t) => t.id);
                        const from = ids.indexOf(draggedId);
                        const to = ids.indexOf(track.id);
                        if (from > -1 && to > -1) {
                          const next = [...ids];
                          const [moved] = next.splice(from, 1);
                          next.splice(to, 0, moved);
                          onReorderQueue(next);
                        }
                      }
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    className={`flex items-start justify-between gap-2 py-2.5 rounded-lg transition-all ${
                      isDragging
                        ? 'opacity-45 bg-[#1C140E]'
                        : isDropTarget
                        ? 'bg-[#C87D4B]/14 ring-1 ring-[#E6A972]'
                        : ''
                    }`}
                  >
                    <GripVertical className="mt-2.5 h-3.5 w-3.5 text-[#B0947E]/65 shrink-0 cursor-grab" />
                    <button
                      type="button"
                      onClick={() => onVoteTrack(track.id)}
                      title="Upvote Song"
                      className={`flex flex-col items-center justify-center w-9 h-10 rounded-lg border shrink-0 cursor-pointer ${
                        voted
                          ? 'border-[#C87D4B] bg-[#C87D4B]/20 text-[#E6A972]'
                          : 'border-[#C87D4B]/20 bg-[#050505] text-[#B0947E]'
                      }`}
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span className="font-mono-tabular text-[10px] font-bold">
                        {track.votes}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddWeight(track.id, 1)}
                      title="Add +1 Weight"
                      className="flex h-10 w-5 items-center justify-center rounded-lg border border-[#C87D4B]/20 bg-[#12100C] text-[#B0947E] hover:text-[#E6A972] shrink-0 cursor-pointer"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>

                    <div className="min-w-0 flex-1" title={track.title}>
                      <p className="text-xs font-semibold text-[#FAF6EC] leading-snug break-words">
                        {idx === 0 && (
                          <span className="font-mono-tabular text-[10px] text-[#E6A972] mr-1.5">
                            → {nextDeck}
                          </span>
                        )}
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#B0947E] truncate">
                        {track.artist} · {formatSeconds(track.hookStartSec)}–
                        {formatSeconds(track.hookEndSec)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayTrackNow(track, track.id)}
                        title="Mix Now"
                        aria-label={`Mix Now ${track.title}`}
                        className="rounded-lg border border-[#C87D4B]/40 bg-[#18140C] p-1.5 text-[#E6A972] cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendQueueToDeck('A', track)}
                        title="Send to Deck A"
                        className="font-mono-tabular rounded-lg border border-[#C87D4B]/25 bg-[#050505] px-2 py-1 text-[11px] font-semibold text-[#FAF6EC] hover:border-[#C87D4B] cursor-pointer"
                      >
                        A
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendQueueToDeck('B', track)}
                        title="Send to Deck B"
                        className="font-mono-tabular rounded-lg border border-[#C87D4B]/25 bg-[#050505] px-2 py-1 text-[11px] font-semibold text-[#FAF6EC] hover:border-[#C87D4B] cursor-pointer"
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveQueueTrack(track.id)}
                        title="Remove from Queue"
                        aria-label={`Delete ${track.title}`}
                        className="rounded-lg border border-[#C87D4B]/15 bg-[#050505] p-1.5 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Mobile Crates Tab */}
      {subTab === 'crates' && (
        <section className="rounded-2xl border border-[#C87D4B]/22 bg-[#0B0A08] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {allCrates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCrateId(c.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    selectedCrate?.id === c.id
                      ? 'bg-[#C87D4B] text-[#050505] font-semibold'
                      : 'border border-[#C87D4B]/20 bg-[#050505] text-[#B0947E]'
                  }`}
                >
                  {c.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenAddHook}
              className="inline-flex items-center gap-1 rounded-lg border border-[#C87D4B]/30 bg-[#050505] px-2.5 py-1.5 text-[11px] text-[#FAF6EC] cursor-pointer"
            >
              <Plus className="h-3 w-3 text-[#E6A972]" />
              <span>Add Hook</span>
            </button>

            <div className="flex items-center gap-1.5">
              {(deletedTrackIds.length > 0 || deletedCrateIds.length > 0) && (
                <button
                  type="button"
                  onClick={onRestoreCrates}
                  aria-label="Restore crates"
                  className="rounded-lg border border-[#C87D4B]/25 bg-[#050505] p-1.5 text-[#B0947E] hover:text-[#E6A972] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              {selectedCrate && (
                <button
                  type="button"
                  onClick={() => onDeleteCrate(selectedCrate.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#C24B3A]/40 bg-[#050505] px-2.5 py-1.5 text-[11px] text-[#E06856] cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete Crate</span>
                </button>
              )}
              {selectedCrate && activeCrate.length > 0 && (
                <button
                  type="button"
                  onClick={() => onLoadCrate(selectedCrate.id, activeCrate)}
                  className="rounded-lg bg-[#C87D4B] px-3 py-1.5 text-[11px] font-semibold text-[#050505] cursor-pointer"
                >
                  Load All
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-[rgba(200, 125, 75,0.1)]">
            {activeCrate.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#B0947E]">
                No hooks in this crate.
              </p>
            ) : (
              activeCrate.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2.5 py-2.5"
                >
                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="h-9 w-12 rounded object-cover border border-[#C87D4B]/20 shrink-0"
                  />
                  <div className="min-w-0 flex-1" title={track.title}>
                    <p className="text-xs font-semibold text-[#FAF6EC] leading-snug break-words">
                      {track.title}
                    </p>
                    <p className="text-[11px] text-[#B0947E] truncate">
                      {track.artist} · {formatSeconds(track.hookStartSec)}–
                      {formatSeconds(track.hookEndSec)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPlayTrackNow(track)}
                      title="Play Now"
                      aria-label={`Play ${track.title}`}
                      className="rounded-lg border border-[#C87D4B]/40 bg-[#18140C] p-1.5 text-[#E6A972] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteCrateTrack(track, selectedCrate?.id ?? '')
                      }
                      title="Delete from Crate"
                      aria-label={`Delete ${track.title}`}
                      className="rounded-lg border border-[#C87D4B]/15 bg-[#050505] p-1.5 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Mobile Decks A/B Tab */}
      {subTab === 'decks' && (
        <section className="rounded-2xl border border-[#C87D4B]/22 bg-[#0B0A08] p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(['A', 'B'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDeckTab(d)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold cursor-pointer ${
                  selectedDeckTab === d
                    ? 'border-[#C87D4B] bg-[#18140C] text-[#E6A972]'
                    : 'border-[#C87D4B]/18 bg-[#050505] text-[#B0947E]'
                }`}
              >
                <Disc className="h-3.5 w-3.5" />
                <span>
                  Deck {d} ({d === 'A' ? deckAPlaylist.length : deckBPlaylist.length})
                </span>
              </button>
            ))}
          </div>

          <div className="divide-y divide-[rgba(200, 125, 75,0.1)]">
            {deckList.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#B0947E]">
                Deck {selectedDeckTab} playlist is empty.
              </p>
            ) : (
              deckList.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2.5 py-2.5"
                >
                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="h-9 w-12 rounded object-cover border border-[#C87D4B]/20 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#FAF6EC] truncate">
                      {track.title}
                    </p>
                    <p className="text-[11px] text-[#B0947E] truncate">
                      {track.artist} · {formatSeconds(track.hookStartSec)}–
                      {formatSeconds(track.hookEndSec)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCueDeckTrack(selectedDeckTab, track, true)}
                      aria-label={`Play on Deck ${selectedDeckTab}`}
                      className="rounded-lg border border-[#C87D4B]/40 bg-[#18140C] p-1.5 text-[#E6A972] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveDeckTrack(selectedDeckTab, track.id)}
                      aria-label={`Remove ${track.title}`}
                      className="rounded-lg border border-[#C87D4B]/15 bg-[#050505] p-1.5 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
