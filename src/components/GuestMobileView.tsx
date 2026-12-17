import React, { useEffect, useState } from 'react';
import { ArrowUp, Disc3, Flame, Loader2, Plus, Search } from 'lucide-react';
import type { PartyRoomState, TrackItem } from '../types/dj';
import { extractYouTubeIdClient, formatGenreLabel, formatSeconds } from '../utils/time';

interface GuestMobileViewProps {
  room: PartyRoomState;
  clientId: string;
  onVote: (trackId: string) => void;
  onSubmitRequest: (track: Partial<TrackItem>) => void;
  onSendReaction: (label: string, sender: string) => void;
}

interface SearchSuggestion {
  youtubeId: string;
  title: string;
  artist: string;
  thumbnailUrl: string;
  durationSec: number;
  hookStartSec: number;
  hookEndSec: number;
  hookSource: string;
  bpm: number;
}

export const GuestMobileView: React.FC<GuestMobileViewProps> = ({
  room,
  clientId,
  onVote,
  onSubmitRequest,
  onSendReaction,
}) => {
  const [guestName, setGuestName] = useState(
    () => localStorage.getItem('cuedrop_guest_name') || ''
  );
  const [queryInput, setQueryInput] = useState('');
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const nowTrack = room.nowPlaying.track;

  useEffect(() => {
    const trimmed = queryInput.trim();
    if (!trimmed || trimmed.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const directYtId = extractYouTubeIdClient(trimmed);
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        if (directYtId) {
          const res = await fetch(
            `/api/youtube-meta?url=${encodeURIComponent(trimmed)}`
          );
          if (res.ok) {
            const meta = (await res.json()) as SearchSuggestion;
            setSuggestions([meta]);
          } else {
            setSuggestions([]);
          }
        } else {
          const res = await fetch(
            `/api/youtube-search?q=${encodeURIComponent(trimmed)}`
          );
          if (res.ok) {
            const data = (await res.json()) as { results?: SearchSuggestion[] };
            setSuggestions(Array.isArray(data.results) ? data.results : []);
          } else {
            setSuggestions([]);
          }
        }
      } catch {
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 380);

    return () => clearTimeout(timer);
  }, [queryInput]);

  const handleSelectSuggestion = async (item: SearchSuggestion) => {
    if (room.settings.guestRequestsLocked || submittingId) return;
    setFeedback(null);
    const cleanName = guestName.trim() || 'Party Guest';
    localStorage.setItem('cuedrop_guest_name', cleanName);

    setSubmittingId(item.youtubeId);
    try {
      // Run full YouTube Most Replayed / chapter / structure auto-hook analyzer on server
      const res = await fetch(
        `/api/youtube-meta?url=${encodeURIComponent(item.youtubeId)}`
      );
      const analyzed = res.ok
        ? ((await res.json()) as SearchSuggestion)
        : item;

      const safeStart = Math.max(0, Math.floor(analyzed.hookStartSec ?? item.hookStartSec ?? 35));
      const safeEnd = Math.max(
        safeStart + 12,
        Math.floor(analyzed.hookEndSec ?? item.hookEndSec ?? safeStart + 44)
      );

      onSubmitRequest({
        youtubeId: analyzed.youtubeId || item.youtubeId,
        title: item.title || analyzed.title,
        artist: item.artist || analyzed.artist,
        thumbnailUrl: item.thumbnailUrl || analyzed.thumbnailUrl,
        durationSec: analyzed.durationSec || item.durationSec || 215,
        hookStartSec: safeStart,
        hookEndSec: safeEnd,
        bpm: analyzed.bpm || item.bpm || 120,
        addedBy: cleanName,
        genre: 'custom',
        isCustom: true,
      });

      setQueryInput('');
      setSuggestions([]);
      setFeedback(
        `Added "${item.title}" · Auto-cued hook ${formatSeconds(safeStart)}–${formatSeconds(safeEnd)}`
      );
    } catch {
      setFeedback('Could not reach the server. Please try again.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestions.length > 0) {
      await handleSelectSuggestion(suggestions[0]);
      return;
    }
    const directYtId = extractYouTubeIdClient(queryInput);
    if (directYtId) {
      await handleSelectSuggestion({
        youtubeId: directYtId,
        title: `YouTube Track (${directYtId})`,
        artist: 'Party Request',
        thumbnailUrl: `https://i.ytimg.com/vi/${directYtId}/hqdefault.jpg`,
        durationSec: 215,
        hookStartSec: 40,
        hookEndSec: 84,
        hookSource: 'Smart chorus structure model',
        bpm: 120,
      });
    } else if (queryInput.trim().length >= 2) {
      setFeedback('Pick a song from the YouTube suggestions below.');
    }
  };

  const handleHype = (label: string) => {
    const cleanName = guestName.trim() || 'Guest';
    onSendReaction(label, cleanName);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-12">
      {/* Now Playing Card */}
      <section className="copper-bezel rounded-2xl border border-[#C87D4B]/45 p-5">
          <div className="flex items-center justify-between text-xs text-[#B0947E] mb-3">
            <span className="font-mono-tabular font-semibold text-[#E6A972]">
              ROOM {room.code}
            </span>
            <span>{room.nowPlaying.isPlaying ? 'Spinning Live' : 'Paused'}</span>
          </div>

          {nowTrack ? (
            <div className="flex items-center gap-4">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-[#C87D4B]/80 bg-[#050505]">
                <img
                  src={nowTrack.thumbnailUrl}
                  alt={nowTrack.title}
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover ${
                    room.nowPlaying.isPlaying ? 'animate-vinyl-spin' : ''
                  }`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl font-semibold text-[#FAF6EC] leading-snug break-words">
                  {nowTrack.title}
                </h2>
                <p className="text-xs text-[#B0947E] truncate">
                  {nowTrack.artist}
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {formatGenreLabel(nowTrack.genre)}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 text-sm text-[#B0947E]">
              <Disc3 className="h-6 w-6 text-[#C87D4B]" />
              <span>Waiting for the DJ to drop the first record</span>
            </div>
          )}

          {/* Guest Crowd Reactions */}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#C87D4B]/18 pt-3">
            <span className="text-xs text-[#B0947E] mr-1">Send to TV:</span>
            {['Turn Up', 'Drop It', 'Encore'].map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => handleHype(label)}
                className="liquid-glass-btn inline-flex items-center gap-1 rounded-xl border border-[#C87D4B]/30 px-3 py-1.5 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972] transition-all cursor-pointer"
              >
                <Flame className="h-3.5 w-3.5 text-[#E6A972]" />
                <span>{label}</span>
              </button>
            ))}
          </div>
      </section>

      {/* Request a Song via YouTube Song Name Suggestions (Auto-Hook Engine) */}
      <section className="liquid-glass-card rounded-2xl border border-[#C87D4B]/26 p-5">
        <h3 className="font-display text-lg font-semibold text-[#FAF6EC]">
          Request a Song
        </h3>
        <p className="mt-0.5 text-xs text-[#B0947E]">
          {room.settings.guestRequestsLocked
            ? 'The host has temporarily paused new song requests.'
            : 'Type a song name — pick from YouTube suggestions and CueDrop automatically cues the peak hook.'}
        </p>

        <form onSubmit={handleFormSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your name"
              disabled={room.settings.guestRequestsLocked}
              className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/28 px-3 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none disabled:opacity-50"
            />
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#B0947E]" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => {
                  setQueryInput(e.target.value);
                  setFeedback(null);
                }}
                placeholder="Search song name (or paste YouTube link)..."
                disabled={room.settings.guestRequestsLocked}
                className="liquid-glass-subcard w-full rounded-xl border border-[#C87D4B]/28 pl-9 pr-9 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none disabled:opacity-50"
              />
              {isSearching && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-[#E6A972]" />
              )}
            </div>
          </div>

          {/* YouTube Suggestions Dropdown List */}
          {suggestions.length > 0 && !room.settings.guestRequestsLocked && (
            <div className="liquid-glass-subcard divide-y divide-[rgba(200,125,75,0.14)] overflow-hidden rounded-xl border border-[#C87D4B]/32">
              {suggestions.map((item) => {
                const isAdding = submittingId === item.youtubeId;
                return (
                  <button
                    key={item.youtubeId}
                    type="button"
                    disabled={Boolean(submittingId)}
                    onClick={() => handleSelectSuggestion(item)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-[#16130D] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-10 w-14 rounded object-cover border border-[#C87D4B]/20 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#FAF6EC] leading-snug break-words">
                          {item.title}
                        </p>
                        <p className="text-xs text-[#B0947E] truncate">
                          {item.artist} · {formatSeconds(item.durationSec)} · Auto-hook{' '}
                          <span className="font-mono-tabular text-[#E6A972]">
                            {formatSeconds(item.hookStartSec)}–{formatSeconds(item.hookEndSec)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <span className="liquid-glass-btn-primary inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold shrink-0">
                      {isAdding ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {feedback && (
            <p className="text-xs font-medium text-[#E6A972]">{feedback}</p>
          )}
        </form>
      </section>

      {/* Guest Voting List */}
      <section className="liquid-glass-card rounded-2xl border border-[#C87D4B]/26 p-5">
        <div className="flex items-center justify-between border-b border-[#C87D4B]/18 pb-3">
          <h3 className="font-display text-lg font-semibold text-[#FAF6EC]">
            Vote What Plays Next
          </h3>
          <span className="font-mono-tabular text-xs text-[#B0947E]">
            {room.queue.length} queued
          </span>
        </div>

        <div className="mt-3 divide-y divide-[rgba(200,125,75,0.12)]">
          {room.queue.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#B0947E]">
              No songs in the queue yet — search a song name above to request one.
            </p>
          ) : (
            room.queue.map((track) => {
              const voted = track.voterIds.includes(clientId);
              return (
                <div
                  key={track.id}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="mt-0.5 h-11 w-14 rounded-lg object-cover border border-[#C87D4B]/25 shrink-0"
                    />
                    <div className="min-w-0 flex-1" title={track.title}>
                      <p className="text-sm font-semibold text-[#FAF6EC] leading-snug break-words">
                        {track.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#B0947E]">
                        {track.artist}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-tabular text-[#E6A972]/90">
                          {formatSeconds(track.hookStartSec)}–
                          {formatSeconds(track.hookEndSec)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onVote(track.id)}
                    title={voted ? 'Remove upvote' : 'Upvote song'}
                    aria-label={voted ? `Remove upvote for ${track.title}` : `Upvote ${track.title}`}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                      voted
                        ? 'liquid-glass-tab-active border-[#E6A972]/75'
                        : 'liquid-glass-btn border-[#C87D4B]/28 text-[#FAF6EC] hover:border-[#E6A972]'
                    }`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                    <span className="font-mono-tabular">{track.votes}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
