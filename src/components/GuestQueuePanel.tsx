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
  ShieldCheck,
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
  permanentRoomCode?: string;
  onVote: (trackId: string) => void;
  onAddWeight: (trackId: string, delta?: number) => void;
  onReorder: (orderedIds: string[]) => void;
  onPromote: (trackId: string) => void;
  onRemove: (trackId: string) => void;
  onPlayNow: (track: TrackItem, consumedId: string) => void;
  onSendToDeck: (deckId: DeckId, track: TrackItem) => void;
  onToggleLockRequests: () => void;
  onJoinRoom: (code: string) => void;
  onReturnToMyRoom?: () => void;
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
    className={`group/tip relative inline-flex items-center justify-center rounded-xl border transition-all cursor-pointer ${className}`}
  >
    {children}
    <span
      role="tooltip"
      className="liquid-glass-subcard pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[#C87D4B]/45 px-2 py-0.5 text-[10px] font-medium text-[#FAF6EC] opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100"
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
  permanentRoomCode,
  onVote,
  onAddWeight,
  onReorder,
  onPromote,
  onRemove,
  onPlayNow,
  onSendToDeck,
  onToggleLockRequests,
  onJoinRoom,
  onReturnToMyRoom,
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
    <section className="liquid-glass-card rounded-2xl border border-[#C87D4B]/28 p-5">
      {/* Room Header & Icon Utility Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C87D4B]/18 pb-4">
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
            {permanentRoomCode && permanentRoomCode === room.code && (
              <span
                title="Permanently linked to your Google profile across all devices"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E6A972]/90"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#E6A972]" />
                <span>Permanent</span>
              </span>
            )}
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
            className="liquid-glass-btn !rounded-full h-8 w-8 border-[#C87D4B]/30 text-[#FAF6EC] hover:border-[#E6A972]/65"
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
            className={`!rounded-full h-8 w-8 ${
              showQr
                ? 'liquid-glass-tab-active border-[#E6A972]/65'
                : 'liquid-glass-btn border-[#C87D4B]/30 text-[#FAF6EC] hover:border-[#E6A972]/65'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
          </ActionIconBtn>

          {onSaveQueueAsPlaylist && (
            <ActionIconBtn
              label="Save Queue as Playlist"
              onClick={onSaveQueueAsPlaylist}
              className="liquid-glass-btn !rounded-full h-8 w-8 border-[#C87D4B]/35 text-[#E6A972] hover:border-[#E6A972]/65"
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
              className={`!rounded-full h-8 w-8 ${
                room.settings.guestRequestsLocked
                  ? 'liquid-glass-btn-danger'
                  : 'liquid-glass-btn border-[#C87D4B]/30 text-[#B0947E] hover:text-[#FAF6EC] hover:border-[#E6A972]/65'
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
        <div className="liquid-glass-subcard mt-4 flex flex-wrap items-center justify-between gap-6 rounded-xl border border-[#C87D4B]/24 p-4">
          <div className="flex items-center gap-4">
            <div className="rounded-xl bg-[#FAF6EC] p-2.5 shadow-md">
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
              <p className="mt-1 font-mono-tabular text-xs text-[#E6A972] flex items-center gap-1.5">
                <span>Room Code: {room.code}</span>
                {permanentRoomCode && permanentRoomCode === room.code && (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#E6A972]" aria-label="Permanent profile room" />
                )}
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
                className="liquid-glass-subcard font-mono-tabular w-32 rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-xs text-[#FAF6EC] placeholder:text-[#B0947E]/60 focus:border-[#E6A972] focus:outline-none"
              />
              <button
                type="submit"
                disabled={joinInput.length !== 4}
                className="liquid-glass-btn-primary rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Join
              </button>
            </form>
            {permanentRoomCode ? (
              room.code === permanentRoomCode ? (
                <p className="flex items-center gap-1.5 text-left text-[11px] text-[#B0947E]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#E6A972]" />
                  <span>Locked to your profile across all devices</span>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={onReturnToMyRoom}
                  className="text-left text-xs text-[#E6A972] hover:text-[#FAF6EC] underline underline-offset-4 cursor-pointer"
                >
                  Return to My Room ({permanentRoomCode})
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={onCreateRoom}
                className="text-left text-xs text-[#B0947E] hover:text-[#E6A972] underline underline-offset-4 cursor-pointer"
              >
                Generate new 4-digit room
              </button>
            )}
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
                className={`flex items-start justify-between gap-2.5 py-3 px-2.5 rounded-xl transition-all ${
                  isDragging
                    ? 'opacity-45 bg-[#1C140E]/70'
                    : isDropTarget
                    ? 'bg-[#C87D4B]/18 ring-1 ring-[#E6A972]'
                    : 'hover:bg-white/[0.04]'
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
                      className={`group/tip relative flex flex-col items-center justify-center min-w-[36px] h-10 rounded-xl border transition-all cursor-pointer ${
                        hasVoted
                          ? 'liquid-glass-tab-active border-[#E6A972]/75'
                          : 'liquid-glass-btn border-[#C87D4B]/24 text-[#B0947E] hover:border-[#E6A972]/60 hover:text-[#FAF6EC]'
                      }`}
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span className="font-mono-tabular text-[11px] font-semibold leading-none mt-0.5">
                        {track.votes}
                      </span>
                      <span
                        role="tooltip"
                        className="liquid-glass-subcard pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[#C87D4B]/45 px-2 py-0.5 text-[10px] font-medium text-[#FAF6EC] opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100"
                      >
                        {hasVoted ? 'Remove Upvote' : 'Upvote Song'}
                      </span>
                    </button>

                    {isHost && (
                      <ActionIconBtn
                        label="Add +1 Weight"
                        onClick={() => onAddWeight(track.id, 1)}
                        className="liquid-glass-btn h-10 w-6 rounded-xl border-[#C87D4B]/24 text-[#B0947E] hover:border-[#E6A972] hover:text-[#E6A972]"
                      >
                        <Plus className="h-3 w-3" />
                      </ActionIconBtn>
                    )}
                  </div>

                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="mt-0.5 h-10 w-14 rounded-lg object-cover border border-[#C87D4B]/25 shrink-0"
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
                      className="liquid-glass-btn-primary h-8 w-8"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </ActionIconBtn>

                    <ActionIconBtn
                      label="Send to Deck A"
                      onClick={() => onSendToDeck('A', track)}
                      className="liquid-glass-btn h-8 w-8 border-[#C87D4B]/28 text-[#FAF6EC] hover:border-[#E6A972] hover:text-[#E6A972]"
                    >
                      <span className="font-mono-tabular text-[11px] font-bold">A</span>
                    </ActionIconBtn>

                    <ActionIconBtn
                      label="Send to Deck B"
                      onClick={() => onSendToDeck('B', track)}
                      className="liquid-glass-btn h-8 w-8 border-[#C87D4B]/28 text-[#FAF6EC] hover:border-[#E6A972] hover:text-[#E6A972]"
                    >
                      <span className="font-mono-tabular text-[11px] font-bold">B</span>
                    </ActionIconBtn>

                    {idx > 0 && (
                      <ActionIconBtn
                        label="Play Next"
                        onClick={() => onPromote(track.id)}
                        className="liquid-glass-btn h-8 w-8 border-[#C87D4B]/24 text-[#FAF6EC] hover:border-[#E6A972] hover:text-[#E6A972]"
                      >
                        <ArrowUpToLine className="h-3.5 w-3.5" />
                      </ActionIconBtn>
                    )}

                    <ActionIconBtn
                      label="Remove from Queue"
                      onClick={() => onRemove(track.id)}
                      className="liquid-glass-btn h-8 w-8 border-[#C87D4B]/20 text-[#B0947E] hover:text-[#C24B3A] hover:border-[#C24B3A]/55"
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
