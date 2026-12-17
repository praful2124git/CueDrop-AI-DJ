import React, { useState } from 'react';
import {
  ArrowUp,
  ArrowUpToLine,
  BookmarkPlus,
  Check,
  Copy,
  GripVertical,
  Lock,
  Play,
  Plus,
  QrCode,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { DeckId, PartyRoomState, TrackItem } from '../types/dj';
import { formatSeconds } from '../utils/time';

interface GuestQueuePanelProps {
  room: PartyRoomState;
  clientId: string;
  isHost: boolean;
  activeDeck: DeckId;
  onVote: (trackId: string) => void;
  onAddWeight: (trackId: string, delta?: number) => void;
  onReorder: (orderedIds: string[]) => void;
  onPromote: (trackId: string) => void;
  onRemove: (trackId: string) => void;
  onPlayNow: (track: TrackItem, consumedId: string) => void;
  onSendToDeck: (deckId: DeckId, track: TrackItem) => void;
  onToggleLockRequests: () => void;
  onJoinRoom: (code: string) => void;
  onCreateRoom: () => void;
  onSaveQueueAsPlaylist?: () => void;
}

interface ActionIconBtnProps {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}

const ActionIconBtn: React.FC<ActionIconBtnProps> = ({
  label,
  onClick,
  className = '',
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`group/tip relative inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer ${className}`}
  >
    {children}
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded border border-[#C87D4B]/45 bg-[#050505] px-2 py-0.5 text-[10px] font-medium text-[#FAF6EC] opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100"
    >
      {label}
    </span>
  </button>
);

export const GuestQueuePanel: React.FC<GuestQueuePanelProps> = ({
  room,
  clientId,
  isHost,
  activeDeck,
  onVote,
  onAddWeight,
  onReorder,
  onPromote,
  onRemove,
  onPlayNow,
  onSendToDeck,
  onToggleLockRequests,
  onJoinRoom,
  onCreateRoom,
  onSaveQueueAsPlaylist,
}) => {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const nextMixDeck: DeckId = activeDeck === 'A' ? 'B' : 'A';
  const guestInviteUrl = `${window.location.origin}/?room=${room.code}&mode=guest`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(guestInviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(joinInput)) return;
    onJoinRoom(joinInput);
    setJoinInput('');
  };

  const handleDropOnRow = (targetId: string) => {
    if (!isHost || !draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = room.queue.map((t) => t.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const nextIds = [...ids];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    onReorder(nextIds);
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <section className="rounded-xl border border-[#C87D4B]/25 bg-[#0B0A08] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
      {/* Room Header & Icon Utility Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C87D4B]/16 pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-semibold text-[#FAF6EC]">
              Live Request Queue
            </h2>
            <span className="text-[#B0947E]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-tabular text-sm font-semibold text-[#E6A972]">
              Room {room.code}
            </span>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#B0947E]">
            <Users className="h-3.5 w-3.5" />
            <span className="font-mono-tabular">
              {room.connectedCount} connected
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Next mix routes to{' '}
              <span className="font-mono-tabular font-semibold text-[#E6A972]">
                Deck {nextMixDeck}
              </span>
              {isHost ? ' · Drag rows to reorder' : ''}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <ActionIconBtn
            label={copied ? 'Guest Link Copied' : 'Copy Guest Link'}
            onClick={handleCopyInvite}
            className="h-8 w-8 border-[#C87D4B]/28 bg-[#12100C] text-[#FAF6EC] hover:border-[#C87D4B]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#E6A972]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#B0947E]" />
            )}
          </ActionIconBtn>

          <ActionIconBtn
            label="QR Invite & Switch Room"
            onClick={() => setShowQr((s) => !s)}
            className={`h-8 w-8 ${
              showQr
                ? 'border-[#C87D4B] bg-[#C87D4B]/15 text-[#E6A972]'
                : 'border-[#C87D4B]/28 bg-[#12100C] text-[#FAF6EC] hover:border-[#C87D4B]'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
          </ActionIconBtn>

          {onSaveQueueAsPlaylist && (
            <ActionIconBtn
              label="Save Queue as Playlist"
              onClick={onSaveQueueAsPlaylist}
              className="h-8 w-8 border-[#C87D4B]/35 bg-[#12100C] text-[#E6A972] hover:border-[#C87D4B]"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
            </ActionIconBtn>
          )}

          {isHost && (
            <ActionIconBtn
              label={
                room.settings.guestRequestsLocked
                  ? 'Unlock Guest Requests'
                  : 'Lock Guest Requests'
              }
              onClick={onToggleLockRequests}
              className={`h-8 w-8 ${
                room.settings.guestRequestsLocked
                  ? 'border-[#C24B3A] bg-[#C24B3A]/15 text-[#C24B3A]'
                  : 'border-[#C87D4B]/28 bg-[#12100C] text-[#B0947E] hover:text-[#FAF6EC] hover:border-[#C87D4B]'
              }`}
            >
              {room.settings.guestRequestsLocked ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
            </ActionIconBtn>
          )}
        </div>
      </div>

      {/* Expandable QR & 4-Digit Numeric Room Switcher Drawer */}
      {showQr && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-6 rounded-lg border border-[#C87D4B]/22 bg-[#050505] p-4">
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-[#FAF6EC] p-2.5">
              <QRCodeSVG
                value={guestInviteUrl}
                size={96}
                bgColor="#FAF6EC"
                fgColor="#050505"
              />
            </div>
            <div>
              <p className="font-display text-base font-semibold text-[#FAF6EC]">
                Scan to request &amp; upvote tracks
              </p>
              <p className="mt-1 font-mono-tabular text-xs text-[#E6A972]">
                Room Code: {room.code}
              </p>
              <p className="mt-1 text-xs text-[#B0947E] max-w-xs break-all">
                {guestInviteUrl}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{4}"
                value={joinInput}
                onChange={(e) =>
                  setJoinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="4-digit code"
                maxLength={4}
                className="font-mono-tabular w-32 rounded-lg border border-[#C87D4B]/25 bg-[#12100C] px-3 py-2 text-xs text-[#FAF6EC] placeholder:text-[#B0947E]/60 focus:border-[#C87D4B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={joinInput.length !== 4}
                className="rounded-lg border border-[#C87D4B]/25 bg-[#12100C] px-3 py-2 text-xs font-medium text-[#FAF6EC] hover:border-[#C87D4B] disabled:opacity-40 cursor-pointer"
              >
                Join
              </button>
            </form>
            <button
              type="button"
              onClick={onCreateRoom}
              className="text-left text-xs text-[#B0947E] hover:text-[#E6A972] underline underline-offset-4 cursor-pointer"
            >
              Generate new 4-digit room
            </button>
          </div>
        </div>
      )}

      {/* Queue Rows: Full Song Title + Compact Icon Controls with Hover Titles */}
      <div className="mt-4 divide-y divide-[rgba(200, 125, 75,0.1)]">
        {room.queue.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-[#FAF6EC]">
              The upcoming rotation is empty
            </p>
            <p className="mt-1 text-xs text-[#B0947E]">
              Load a vinyl crate or share the 4-digit room code so guests can request songs.
            </p>
          </div>
        ) : (
          room.queue.map((track, idx) => {
            const hasVoted = track.voterIds.includes(clientId);
            const isDragging = draggedId === track.id;
            const isDropTarget = dragOverId === track.id && draggedId !== track.id;
            return (
              <div
                key={track.id}
                draggable={isHost}
                onDragStart={(e) => {
                  if (!isHost) return;
                  setDraggedId(track.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', track.id);
                }}
                onDragOver={(e) => {
                  if (!isHost || !draggedId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverId !== track.id) setDragOverId(track.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === track.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnRow(track.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`flex items-start justify-between gap-2.5 py-3 px-2 rounded-lg transition-all ${
                  isDragging
                    ? 'opacity-45 bg-[#1C140E]'
                    : isDropTarget
                    ? 'bg-[#C87D4B]/14 ring-1 ring-[#E6A972]'
                    : 'hover:bg-[#16130D]'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {isHost && (
                    <span
                      title="Drag to reorder queue"
                      className="mt-2.5 text-[#B0947E]/65 hover:text-[#E6A972] cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                  )}

                  {/* Vote & Weight Icon Controls */}
                  <div className="flex items-center gap-1 shrink-0 mt-0.5">
                    <button
                      type="button"
                      onClick={() => onVote(track.id)}
                      title={hasVoted ? 'Remove upvote' : 'Upvote song'}
                      aria-label={hasVoted ? `Remove upvote for ${track.title}` : `Upvote ${track.title}`}
                      className={`group/tip relative flex flex-col items-center justify-center min-w-[36px] h-10 rounded-lg border transition-colors cursor-pointer ${
                        hasVoted
                          ? 'border-[#C87D4B] bg-[#C87D4B]/20 text-[#E6A972]'
                          : 'border-[#C87D4B]/22 bg-[#050505] text-[#B0947E] hover:border-[#C87D4B]/60 hover:text-[#FAF6EC]'
                      }`}
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span className="font-mono-tabular text-[11px] font-semibold leading-none mt-0.5">
                        {track.votes}
                      </span>
                      <span
                        role="tooltip"
                        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded border border-[#C87D4B]/45 bg-[#050505] px-2 py-0.5 text-[10px] font-medium text-[#FAF6EC] opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100"
                      >
                        {hasVoted ? 'Remove Upvote' : 'Upvote Song'}
                      </span>
                    </button>

                    {isHost && (
                      <ActionIconBtn
                        label="Add +1 Weight"
                        onClick={() => onAddWeight(track.id, 1)}
                        className="h-10 w-6 rounded-lg border-[#C87D4B]/20 bg-[#12100C] text-[#B0947E] hover:border-[#C87D4B] hover:text-[#E6A972]"
                      >
                        <Plus className="h-3 w-3" />
                      </ActionIconBtn>
                    )}
                  </div>

                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="mt-0.5 h-10 w-14 rounded object-cover border border-[#C87D4B]/20 shrink-0"
                  />

                  <div className="min-w-0 flex-1" title={`${track.title} — ${track.artist}`}>
                    {idx === 0 && (
                      <span className="mb-0.5 inline-block font-mono-tabular text-[10px] font-semibold tracking-wider text-[#E6A972]">
                        NEXT → DECK {nextMixDeck}
                      </span>
                    )}
                    <p
                      title={track.title}
                      className="text-sm font-semibold text-[#FAF6EC] leading-snug break-words"
                    >
                      {track.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#B0947E] break-words">
                      {track.artist}
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[#E6A972]/90">
                        {formatSeconds(track.hookStartSec)}–{formatSeconds(track.hookEndSec)}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>by {track.addedBy}</span>
                    </p>
                  </div>
                </div>

                {isHost && (
                  <div className="mt-0.5 flex items-center gap-1 shrink-0">
                    <ActionIconBtn
                      label="Mix Now"
                      onClick={() => onPlayNow(track, track.id)}
                      className="h-8 w-8 border-[#C87D4B]/45 bg-[#C87D4B]/15 text-[#E6A972] hover:bg-[#C87D4B] hover:text-[#050505]"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </ActionIconBtn>

                    <ActionIconBtn
                      label="Send to Deck A"
                      onClick={() => onSendToDeck('A', track)}
                      className="h-8 w-8 border-[#C87D4B]/25 bg-[#12100C] text-[#FAF6EC] hover:border-[#C87D4B] hover:text-[#E6A972]"
                    >
                      <span className="font-mono-tabular text-[11px] font-bold">A</span>
                    </ActionIconBtn>

                    <ActionIconBtn
                      label="Send to Deck B"
                      onClick={() => onSendToDeck('B', track)}
                      className="h-8 w-8 border-[#C87D4B]/25 bg-[#12100C] text-[#FAF6EC] hover:border-[#C87D4B] hover:text-[#E6A972]"
                    >
                      <span className="font-mono-tabular text-[11px] font-bold">B</span>
                    </ActionIconBtn>

                    {idx > 0 && (
                      <ActionIconBtn
                        label="Play Next"
                        onClick={() => onPromote(track.id)}
                        className="h-8 w-8 border-[#C87D4B]/20 bg-[#12100C] text-[#FAF6EC] hover:border-[#C87D4B] hover:text-[#E6A972]"
                      >
                        <ArrowUpToLine className="h-3.5 w-3.5" />
                      </ActionIconBtn>
                    )}

                    <ActionIconBtn
                      label="Remove from Queue"
                      onClick={() => onRemove(track.id)}
                      className="h-8 w-8 border-[#C87D4B]/18 bg-[#050505] text-[#B0947E] hover:text-[#C24B3A] hover:border-[#C24B3A]/55"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </ActionIconBtn>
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
