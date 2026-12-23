import React, { useState } from 'react';
import {
  Disc3,
  Eye,
  EyeOff,
  ListMusic,
  Pause,
  Play,
  Scissors,
  SkipForward,
} from 'lucide-react';
import type { DeckId, DeckRuntime, TrackItem } from '../types/dj';
import { formatGenreLabel, formatSeconds } from '../utils/time';

interface VinylTurntableProps {
  deckId: DeckId;
  runtime: DeckRuntime;
  isActiveDeck: boolean;
  hookOnlyMode: boolean;
  deckPlaylistCount: number;
  nextInDeckPlaylist: TrackItem | null;
  onTogglePlay: () => void;
  onJumpToHook: () => void;
  onSeek: (seconds: number) => void;
  onMixNext: () => void;
  onOpenDeckManager: (deckId: DeckId) => void;
}

export const VinylTurntable: React.FC<VinylTurntableProps> = ({
  deckId,
  runtime,
  isActiveDeck,
  hookOnlyMode,
  deckPlaylistCount,
  nextInDeckPlaylist,
  onTogglePlay,
  onJumpToHook,
  onSeek,
  onMixNext,
  onOpenDeckManager,
}) => {
  const [showVideoMonitor, setShowVideoMonitor] = useState(false);
  const track = runtime.track;
  const containerId = deckId === 'A' ? 'yt-deck-a' : 'yt-deck-b';

  const duration = Math.max(1, runtime.duration || track?.durationSec || 200);
  const current = Math.min(duration, Math.max(0, runtime.currentTime));
  const progressPct = Math.min(100, Math.max(0, (current / duration) * 100));

  const hookStartPct = track ? Math.min(100, (track.hookStartSec / duration) * 100) : 0;
  const hookEndPct = track ? Math.min(100, (track.hookEndSec / duration) * 100) : 0;
  const hookWidthPct = Math.max(4, hookEndPct - hookStartPct);

  return (
    <section
      aria-label={`Turntable Deck ${deckId}`}
      className={`copper-bezel relative flex h-full flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-colors ${
        isActiveDeck ? 'border-[#E6A972]/55' : 'border-[#C87D4B]/26'
      }`}
    >
        {/* Deck Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#C87D4B]/18 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-base font-semibold text-[#FAF6EC]">
              Deck {deckId}
            </span>
            <span className="text-[#B0947E]" aria-hidden="true">
              ·
            </span>
            <span
              className={`font-mono-tabular text-[11px] font-medium whitespace-nowrap ${
                isActiveDeck && runtime.isPlaying
                  ? 'text-[#E6A972]'
                  : isActiveDeck
                  ? 'text-[#C87D4B]'
                  : 'text-[#B0947E]'
              }`}
            >
              {isActiveDeck && runtime.isPlaying
                ? 'ON AIR'
                : isActiveDeck
                ? 'STANDBY'
                : 'CUED'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenDeckManager(deckId)}
              className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/32 px-2.5 py-1 text-xs font-medium text-[#E6A972] hover:border-[#E6A972]/65 transition-all cursor-pointer whitespace-nowrap"
            >
              <ListMusic className="h-3.5 w-3.5" />
              <span>Deck List ({deckPlaylistCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowVideoMonitor((v) => !v)}
              title={showVideoMonitor ? 'Show Vinyl Platter' : 'Show Video Monitor'}
              className="liquid-glass-btn inline-flex items-center gap-1 rounded-xl border border-[#C87D4B]/25 px-2.5 py-1 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972]/65 transition-all cursor-pointer whitespace-nowrap"
            >
              {showVideoMonitor ? (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-[#E6A972]" />
                  <span>Platter</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5 text-[#B0947E]" />
                  <span>Video</span>
                </>
              )}
            </button>
          </div>
        </div>

      {/* Platter + Persistent YouTube Mount */}
      <div className="relative my-4 flex items-center justify-center min-h-[244px]">
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
            showVideoMonitor
              ? 'z-20 opacity-100 pointer-events-auto'
              : 'z-0 opacity-[0.01] pointer-events-none'
          }`}
        >
          <div className="w-full max-w-[340px] aspect-video overflow-hidden rounded-lg border border-[#C87D4B]/40 bg-black shadow-xl">
            <div id={containerId} className="h-full w-full" />
          </div>
        </div>

        {/* Luxury 24k Gold-Rimmed Obsidian Vinyl Platter */}
        <div
          className={`relative z-10 flex items-center justify-center transition-opacity duration-200 ${
            showVideoMonitor ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="relative flex h-44 w-44 sm:h-52 sm:w-52 xl:h-56 xl:w-56 items-center justify-center rounded-full border-2 border-[#C87D4B]/45 bg-[#050505] shadow-[0_18px_45px_rgba(0,0,0,0.9),inset_0_0_20px_rgba(200, 125, 75,0.12)]">
            <div
              className="absolute inset-1.5 rounded-full border border-dashed border-[#C87D4B]/35"
              aria-hidden="true"
            />

            {/* Spinning Vinyl Disc */}
            <div
              className={`relative flex h-36 w-36 sm:h-44 sm:w-44 xl:h-48 xl:w-48 items-center justify-center rounded-full bg-[radial-gradient(circle_at_center,#1b1710_0%,#060504_32%,#15120c_34%,#050505_60%,#16130d_62%,#050505_100%)] border border-[#C87D4B]/15 ${
                runtime.isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-paused'
              }`}
            >
              <div
                className="pointer-events-none absolute inset-0 rounded-full bg-[conic-gradient(from_40deg,transparent_0deg,rgba(230, 169, 114,0.1)_32deg,transparent_68deg,transparent_180deg,rgba(230, 169, 114,0.08)_215deg,transparent_252deg)]"
                aria-hidden="true"
              />
              <div
                className="absolute inset-4 rounded-full border border-[#C87D4B]/[0.08]"
                aria-hidden="true"
              />
              <div
                className="absolute inset-8 rounded-full border border-[#C87D4B]/[0.08]"
                aria-hidden="true"
              />

              {/* Center Record Label Artwork */}
              <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-[#C87D4B] bg-[#12100C] shadow-md">
                {track ? (
                  <img
                    src={track.thumbnailUrl}
                    alt={`${track.title} vinyl label`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Disc3 className="h-8 w-8 text-[#B0947E]" />
                  </div>
                )}
                <div className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#C87D4B] bg-[#050505]" />
              </div>
            </div>

            {/* Precision Machined Gold Tonearm */}
            <div
              className="pointer-events-none absolute -right-3 top-2 origin-top-right transition-transform duration-500 ease-out"
              style={{
                transform: runtime.isPlaying ? 'rotate(22deg)' : 'rotate(2deg)',
              }}
              aria-hidden="true"
            >
              <div className="h-8 w-8 rounded-full border border-[#C87D4B]/70 bg-gradient-to-b from-[#2E2718] to-[#12100C] shadow-md" />
              <div className="mx-auto -mt-2 h-28 w-1.5 rounded-full bg-gradient-to-b from-[#E6A972] via-[#C87D4B] to-[#6E3E20] shadow" />
              <div className="mx-auto -mt-1 h-4 w-3 rounded-sm bg-[#C87D4B] border border-[#050505]" />
            </div>
          </div>
        </div>
      </div>

      {/* Track Metadata & OLED Hook Bar */}
      <div className="space-y-3">
        <div className="min-h-[52px]">
          {track ? (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#FAF6EC] truncate">
                  {track.title}
                </h3>
                {track.bpm && (
                  <span className="font-mono-tabular text-xs text-[#C87D4B] shrink-0">
                    {track.bpm} BPM
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#B0947E] truncate">
                {track.artist}
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                {formatGenreLabel(track.genre)}
              </p>
            </>
          ) : (
            <div className="flex h-[52px] items-center text-sm text-[#B0947E]">
              Load a track from Deck {deckId}&apos;s playlist
            </div>
          )}
        </div>

        {runtime.errorMsg && (
          <p className="text-xs font-medium text-[#C24B3A]">{runtime.errorMsg}</p>
        )}

        {/* Recessed OLED Hook Progress Bar */}
        <div className="space-y-1.5">
          <div
            role="slider"
            tabIndex={0}
            aria-label={`Deck ${deckId} track position`}
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={Math.round(current)}
            onClick={(e) => {
              if (!track) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / rect.width)
              );
              onSeek(Math.round(ratio * duration));
            }}
            className="relative h-3 w-full cursor-pointer overflow-hidden rounded-sm border border-[#C87D4B]/25 bg-[#050505]"
          >
            {track && (
              <div
                className="absolute inset-y-0 bg-[#C87D4B]/28 border-x border-[#E6A972]/85"
                style={{
                  left: `${hookStartPct}%`,
                  width: `${hookWidthPct}%`,
                }}
              />
            )}
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#C87D4B] to-[#E6A972] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between font-mono-tabular text-[11px] text-[#B0947E]">
            <span>{formatSeconds(current)}</span>
            {track && (
              <span className="text-[#E6A972]">
                Hook {formatSeconds(track.hookStartSec)} – {formatSeconds(track.hookEndSec)}
              </span>
            )}
            <span>{formatSeconds(duration)}</span>
          </div>
        </div>

        {/* Next in Deck's Own Playlist Preview */}
        <div className="liquid-glass-subcard flex items-center justify-between gap-2 rounded-xl border border-[#C87D4B]/20 px-3 py-2 text-xs">
          <span className="text-[#B0947E] shrink-0">Deck {deckId} Next:</span>
          <span className="truncate font-medium text-[#FAF6EC]">
            {nextInDeckPlaylist ? nextInDeckPlaylist.title : 'Empty deck list'}
          </span>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            disabled={!track}
            onClick={onTogglePlay}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
              runtime.isPlaying
                ? 'liquid-glass-btn-danger'
                : 'liquid-glass-btn-primary'
            }`}
          >
            {runtime.isPlaying ? (
              <>
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                <span>{hookOnlyMode ? 'Play Hook' : 'Play'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!track}
            onClick={onJumpToHook}
            title="Cue straight to the track's hook start"
            className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/30 px-3 py-2.5 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972]/65 transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5 text-[#E6A972]" />
            <span>Cue</span>
          </button>

          {isActiveDeck && (
            <button
              type="button"
              onClick={onMixNext}
              title="Crossfade into the next track now"
              className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/30 px-3 py-2.5 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972]/65 transition-all cursor-pointer whitespace-nowrap"
            >
              <SkipForward className="h-3.5 w-3.5 text-[#E6A972]" />
              <span>Mix</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
