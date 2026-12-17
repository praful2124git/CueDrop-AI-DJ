import React, { useEffect, useMemo, useState } from 'react';
import { ListPlus, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { CURATED_CRATES } from '../data/curatedCrates';
import type { GenreId, TrackItem, UserCustomCrate } from '../types/dj';
import { formatSeconds } from '../utils/time';

interface CuratedCratesPanelProps {
  activeGenre: GenreId;
  userCustomCrates: UserCustomCrate[];
  deletedTrackIds: string[];
  deletedCrateIds: string[];
  onLoadCrate: (genre: GenreId, tracks: TrackItem[]) => void;
  onQueueTrack: (track: TrackItem) => void;
  onPlayTrackNow: (track: TrackItem) => void;
  onOpenAddHook: () => void;
  onDeleteTrack: (track: TrackItem, crateId: string) => void;
  onDeleteCrate: (crateId: string) => void;
  onRestoreCrates: () => void;
}

export const CuratedCratesPanel: React.FC<CuratedCratesPanelProps> = ({
  activeGenre,
  userCustomCrates,
  deletedTrackIds,
  deletedCrateIds,
  onLoadCrate,
  onQueueTrack,
  onPlayTrackNow,
  onOpenAddHook,
  onDeleteTrack,
  onDeleteCrate,
  onRestoreCrates,
}) => {
  const [selectedCrateId, setSelectedCrateId] = useState<string>(activeGenre);

  const visibleCuratedCrates = useMemo(() => {
    return CURATED_CRATES.filter((c) => !deletedCrateIds.includes(c.id)).map(
      (crate) => ({
        ...crate,
        tracks: crate.tracks.filter((t) => !deletedTrackIds.includes(t.id)),
      })
    );
  }, [deletedCrateIds, deletedTrackIds]);

  const allCrates = useMemo(
    () => [
      ...visibleCuratedCrates.map((c) => ({
        id: c.id as string,
        name: c.name,
        coverImage: c.coverImage,
        tracks: c.tracks,
        isUserCrate: false,
      })),
      ...userCustomCrates.map((c) => ({
        id: c.id,
        name: c.name,
        coverImage: c.coverImage,
        tracks: c.tracks,
        isUserCrate: true,
      })),
    ],
    [userCustomCrates, visibleCuratedCrates]
  );

  useEffect(() => {
    if (allCrates.length > 0 && !allCrates.some((c) => c.id === selectedCrateId)) {
      setSelectedCrateId(allCrates[0].id);
    }
  }, [allCrates, selectedCrateId]);

  const selectedCrate = allCrates.find((c) => c.id === selectedCrateId) ?? allCrates[0];
  const displayedTracks = selectedCrate?.tracks ?? [];

  const hasDeletedDefaults =
    deletedTrackIds.length > 0 || deletedCrateIds.length > 0;

  return (
    <section className="rounded-xl border border-[#C87D4B]/25 bg-[#0B0A08] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C87D4B]/16 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#FAF6EC]">
            Curated Vinyl Crates
          </h2>
          <p className="mt-0.5 text-xs text-[#B0947E]">
            Pre-mapped peak hook windows plus your saved custom crates
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasDeletedDefaults && (
            <button
              type="button"
              onClick={onRestoreCrates}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C87D4B]/25 bg-[#12100C] px-3 py-2 text-xs font-medium text-[#B0947E] hover:text-[#E6A972] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restore Crates</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAddHook}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C87D4B]/30 bg-[#12100C] px-3 py-2 text-xs font-medium text-[#FAF6EC] hover:border-[#C87D4B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 text-[#E6A972]" />
            <span>Add Custom Hook</span>
          </button>
          {selectedCrate && displayedTracks.length > 0 && (
            <button
              type="button"
              onClick={() => onLoadCrate(selectedCrate.id, displayedTracks)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C87D4B] px-3.5 py-2 text-xs font-semibold text-[#050505] hover:bg-[#E6A972] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ListPlus className="h-3.5 w-3.5" />
              <span>Load Crate to Queue</span>
            </button>
          )}
        </div>
      </div>

      {/* Curated + User Profile Saved Crates Grid */}
      {allCrates.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#C87D4B]/25 bg-[#050505] py-10 text-center">
          <p className="text-sm font-medium text-[#FAF6EC]">No crates available</p>
          <p className="mt-1 text-xs text-[#B0947E]">
            Create a custom crate with a song hook or restore the default crates.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {allCrates.map((crate) => {
            const isSelected = selectedCrate?.id === crate.id;
            return (
              <div
                key={crate.id}
                className={`group relative flex flex-col overflow-hidden rounded-lg border text-left transition-transform duration-150 hover:-translate-y-0.5 ${
                  isSelected
                    ? 'border-[#C87D4B] bg-[#16130D]'
                    : 'border-[#C87D4B]/16 bg-[#070605] hover:border-[#C87D4B]/45'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedCrateId(crate.id)}
                  className="flex flex-1 flex-col text-left cursor-pointer"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-[#12100C]">
                    <img
                      src={crate.coverImage}
                      alt={crate.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    {crate.isUserCrate && (
                      <span className="absolute left-1.5 top-1.5 rounded bg-[#050505]/85 border border-[#C87D4B]/45 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold uppercase tracking-wider text-[#E6A972]">
                        Saved
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 pr-8">
                    <p
                      title={crate.name}
                      className="text-xs font-semibold text-[#FAF6EC] line-clamp-1"
                    >
                      {crate.name}
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-[11px] text-[#B0947E]">
                      {crate.tracks.length} hooks
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCrate(crate.id);
                  }}
                  title={`Delete ${crate.name} crate`}
                  aria-label={`Delete ${crate.name} crate`}
                  className="absolute bottom-2 right-2 rounded p-1 text-[#B0947E] hover:bg-[#1E1912] hover:text-[#C24B3A] transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Crate Header Bar + Delete Crate Action */}
      {selectedCrate && (
        <div className="mt-5 flex items-center justify-between border-t border-[#C87D4B]/16 pt-4 pb-2">
          <span className="font-mono-tabular text-xs font-semibold tracking-wider text-[#E6A972]">
            {selectedCrate.name.toUpperCase()}
          </span>
          <button
            type="button"
            onClick={() => onDeleteCrate(selectedCrate.id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#C24B3A]/40 bg-[#12100C] px-2.5 py-1 text-[11px] font-medium text-[#E06856] hover:bg-[#C24B3A]/15 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            <span>Delete Crate</span>
          </button>
        </div>
      )}

      {/* Selected Crate Tracklist */}
      <div className="divide-y divide-[rgba(200, 125, 75,0.1)]">
        {displayedTracks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-sm font-medium text-[#FAF6EC]">
              No tracks in this crate yet
            </p>
            <p className="mt-1 text-xs text-[#B0947E]">
              Add a custom hook or restore default crates above.
            </p>
            <button
              type="button"
              onClick={onOpenAddHook}
              className="mt-4 rounded-lg bg-[#C87D4B] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#E6A972] cursor-pointer"
            >
              Add YouTube Hook
            </button>
          </div>
        ) : (
          displayedTracks.map((track, idx) => (
            <div
              key={track.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 hover:bg-[#16130D] px-2 rounded-lg transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="font-mono-tabular w-5 text-xs text-[#B0947E] shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <img
                  src={track.thumbnailUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="h-10 w-14 rounded object-cover border border-[#C87D4B]/20 shrink-0"
                />
                <div className="min-w-0 flex-1" title={track.title}>
                  <p className="text-sm font-semibold text-[#FAF6EC] leading-snug break-words">
                    {track.title}
                  </p>
                  <p className="text-xs text-[#B0947E] truncate">
                    {track.artist}
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-tabular text-[#E6A972]">
                      {formatSeconds(track.hookStartSec)}–{formatSeconds(track.hookEndSec)}
                    </span>
                    {track.bpm ? (
                      <>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-tabular">{track.bpm} BPM</span>
                      </>
                    ) : null}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayTrackNow(track)}
                  title="Crossfade into this track right now"
                  className="inline-flex items-center gap-1 rounded-md bg-[#C87D4B]/15 border border-[#C87D4B]/45 px-2.5 py-1.5 text-xs font-medium text-[#E6A972] hover:bg-[#C87D4B] hover:text-[#050505] transition-colors cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQueueTrack(track)}
                  title="Append to end of live queue"
                  className="rounded-md border border-[#C87D4B]/20 bg-[#12100C] px-2.5 py-1.5 text-xs text-[#B0947E] hover:text-[#FAF6EC] transition-colors cursor-pointer"
                >
                  + Queue
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTrack(track, selectedCrate?.id ?? '')}
                  title={`Delete ${track.title}`}
                  aria-label={`Delete ${track.title}`}
                  className="rounded-md border border-[#C87D4B]/16 bg-[#070605] p-1.5 text-[#B0947E] hover:border-[#C24B3A]/60 hover:text-[#C24B3A] transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
