import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Pause, Play, SkipForward, Tv, X, ZoomIn } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { ReactionBurst, TrackItem } from '../types/dj';
import { formatGenreLabel, formatSeconds } from '../utils/time';

interface PartyTVVisualizerProps {
  isOpen: boolean;
  roomCode: string;
  currentTrack: TrackItem | null;
  nextTrack: TrackItem | null;
  isPlaying: boolean;
  currentTimeSec: number;
  secondsUntilMix: number;
  reactions: ReactionBurst[];
  onTogglePlay: () => void;
  onMixNow: () => void;
  onClose: () => void;
}

export const PartyTVVisualizer: React.FC<PartyTVVisualizerProps> = ({
  isOpen,
  roomCode,
  currentTrack,
  nextTrack,
  isPlaying,
  currentTimeSec,
  secondsUntilMix,
  reactions,
  onTogglePlay,
  onMixNow,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const guestUrl = `${window.location.origin}/?room=${roomCode}&mode=guest`;

  useEffect(() => {
    if (!isOpen) {
      setQrZoomOpen(false);
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (qrZoomOpen) {
          setQrZoomOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose, qrZoomOpen]);

  // 60fps Obsidian & 24k Gold Harmonic Canvas
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = 56;
    const heights = new Array<number>(barCount).fill(0.08);
    const bpm = currentTrack?.bpm || 124;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (time: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const beatHz = bpm / 60;
      const beatPulse = isPlaying
        ? 0.5 + 0.5 * Math.pow(Math.sin(time * 0.001 * Math.PI * beatHz), 2)
        : 0.15;

      const cx = w * 0.34;
      const cy = h * 0.48;
      const glow = ctx.createRadialGradient(
        cx,
        cy,
        40,
        cx,
        cy,
        Math.min(w, h) * 0.46
      );
      glow.addColorStop(0, `rgba(200, 125, 75, ${0.16 + beatPulse * 0.14})`);
      glow.addColorStop(0.55, `rgba(154, 90, 49, ${0.06 + beatPulse * 0.05})`);
      glow.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const activeBarCount = w < 520 ? 24 : w < 900 ? 38 : barCount;
      const gap = w < 520 ? 4 : 5;
      const horizontalPad = w < 520 ? 24 : 96;
      const barWidth = Math.max(
        3,
        Math.floor((w - horizontalPad - gap * (activeBarCount - 1)) / activeBarCount)
      );
      const totalWidth = activeBarCount * barWidth + gap * (activeBarCount - 1);
      const startX = (w - totalWidth) / 2;
      const baseY = h - (h < 680 ? 18 : 34);
      const maxBarH = Math.min(145, h * (h < 680 ? 0.14 : 0.2));

      for (let i = 0; i < activeBarCount; i++) {
        const norm = i / activeBarCount;
        const wave =
          Math.sin(time * 0.004 + i * 0.34) * 0.35 +
          Math.cos(time * 0.007 - i * 0.21) * 0.3 +
          beatPulse * (1 - Math.abs(norm - 0.5) * 1.1) * 0.65;
        const target = isPlaying
          ? Math.max(0.08, Math.min(1, 0.28 + wave * 0.65))
          : 0.06 + 0.03 * Math.sin(time * 0.0015 + i * 0.25);
        heights[i] += (target - heights[i]) * 0.18;

        const bh = heights[i] * maxBarH;
        const x = startX + i * (barWidth + gap);
        const y = baseY - bh;

        const barGrad = ctx.createLinearGradient(x, baseY, x, y);
        barGrad.addColorStop(0, 'rgba(194, 75, 58, 0.72)');
        barGrad.addColorStop(0.5, 'rgba(200, 125, 75, 0.9)');
        barGrad.addColorStop(1, 'rgba(230, 169, 114, 0.98)');

        ctx.fillStyle = barGrad;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, bh, 3);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [currentTrack?.bpm, isOpen, isPlaying]);

  if (!isOpen) return null;

  const duration = Math.max(1, currentTrack?.durationSec || 200);
  const pct = currentTrack
    ? Math.min(100, Math.max(0, (currentTimeSec / duration) * 100))
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Party TV Visualizer Mode"
      className="fixed inset-0 z-50 flex h-dvh w-full flex-col justify-between overflow-hidden bg-[#050505] text-[#FAF6EC] pt-safe pb-safe px-safe"
    >
      {/* Fullscreen Harmonic Canvas */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Top TV Bar */}
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-4 lg:px-8">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <img
              src="/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png"
              alt="CueDrop logo"
              className="h-9 w-9 sm:h-11 sm:w-11 lg:h-12 lg:w-12 object-contain mix-blend-lighten shrink-0"
            />
            <span className="font-display text-xs sm:text-base font-semibold leading-none tracking-tight text-[#FAF6EC]">
              CueDrop
            </span>
          </div>
          <div
            role="group"
            aria-label="Switch between DJ Console and TV Visualizer"
            className="liquid-glass-tabs inline-flex items-center gap-0.5 sm:gap-1 rounded-xl border border-[#C87D4B]/30 p-0.5 sm:p-1 shrink-0"
          >
            <button
              type="button"
              onClick={onClose}
              title="DJ Console"
              aria-label="DJ Console"
              aria-pressed={false}
              className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[#B0947E] hover:text-[#FAF6EC] hover:bg-white/[0.06] transition-all cursor-pointer"
            >
              <Disc3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              title="TV Visualizer"
              aria-label="TV Visualizer"
              aria-pressed={true}
              className="liquid-glass-tab-active inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg cursor-default"
            >
              <Tv className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
          <span className="hidden sm:inline text-[#B0947E]" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline font-mono-tabular text-xs sm:text-sm text-[#E6A972] whitespace-nowrap">
            ROOM {roomCode}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="liquid-glass-btn inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-[#C87D4B]/32 px-2.5 py-2 sm:px-4 text-xs font-semibold text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={onMixNow}
            aria-label="Mix Next"
            className="liquid-glass-btn inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-[#C87D4B]/32 px-2.5 py-2 sm:px-4 text-xs font-semibold text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
          >
            <SkipForward className="h-4 w-4 text-[#E6A972]" />
            <span className="hidden sm:inline">Mix Next</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit TV Mode"
            className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/32 px-2.5 py-2 sm:px-4 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span className="hidden md:inline">Exit TV Mode</span>
          </button>
        </div>
      </div>

      {/* Center TV Stage */}
      <div className="relative z-10 mx-auto grid w-full max-w-[1380px] 2xl:max-w-[1640px] flex-1 min-h-0 grid-cols-1 content-center items-center gap-4 px-4 pb-12 sm:gap-8 sm:px-8 sm:pb-16 lg:grid-cols-12 lg:gap-12">
        {/* Left: Oversized Spinning Vinyl */}
        <div className="flex justify-center lg:col-span-5">
          <div className="relative flex aspect-square h-[min(32dvh,15rem)] sm:h-[min(38dvh,20rem)] lg:h-[min(52dvh,23rem)] 2xl:h-[min(56dvh,27rem)] items-center justify-center rounded-full border-4 border-[#C87D4B]/35 bg-[#050505] shadow-[0_24px_90px_rgba(0,0,0,0.95)]">
            <div
              className={`relative flex aspect-square h-[88%] items-center justify-center rounded-full bg-[radial-gradient(circle_at_center,#1a1711_0%,#060504_35%,#14110b_37%,#050505_62%,#16130c_64%,#050505_100%)] border border-[#C87D4B]/20 ${
                isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-paused'
              }`}
            >
              <div className="relative aspect-square h-[40%] overflow-hidden rounded-full border-2 border-[#C87D4B] bg-[#12100C]">
                {currentTrack ? (
                  <img
                    src={currentTrack.thumbnailUrl}
                    alt={currentTrack.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <img
                    src="/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png"
                    alt="CueDrop Emblem"
                    className="h-full w-full bg-black object-contain p-2.5"
                  />
                )}
                <div className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#C87D4B] bg-[#050505]" />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Now Playing & Up Next & QR Scan */}
        <div className="space-y-4 sm:space-y-6 lg:col-span-7 min-w-0">
          {currentTrack ? (
            <div className="space-y-1.5 sm:space-y-3 text-center lg:text-left">
              <p className="font-mono-tabular text-[11px] sm:text-xs font-semibold tracking-widest text-[#E6A972]">
                NOW SPINNING · {formatGenreLabel(currentTrack.genre).toUpperCase()}
              </p>
              <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl 2xl:text-6xl font-bold leading-[1.08] text-[#FAF6EC] [text-wrap:balance] line-clamp-2">
                {currentTrack.title}
              </h1>
              <p className="text-sm sm:text-lg lg:text-xl text-[#B0947E] truncate">
                {currentTrack.artist}
                {currentTrack.bpm ? (
                  <>
                    <span className="mx-2" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-tabular text-xs sm:text-base text-[#E6A972]">
                      {currentTrack.bpm} BPM
                    </span>
                  </>
                ) : null}
              </p>

              {/* Progress Bar */}
              <div className="pt-2 space-y-2 max-w-xl">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#16130D]">
                  <div
                    className="h-full bg-gradient-to-r from-[#C87D4B] to-[#E6A972] transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono-tabular text-xs text-[#B0947E]">
                  <span>{formatSeconds(currentTimeSec)}</span>
                  <span className="text-[#E6A972]">
                    {isPlaying
                      ? `Auto-mixing in ${secondsUntilMix}s`
                      : 'Paused'}
                  </span>
                  <span>
                    Hook {formatSeconds(currentTrack.hookStartSec)}–
                    {formatSeconds(currentTrack.hookEndSec)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <h1 className="font-display text-4xl font-bold text-[#FAF6EC]">
              Ready for the first drop
            </h1>
          )}

          {/* Up Next + Guest QR Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-6 border-t border-[#C87D4B]/18 pt-3 sm:pt-6">
            <div className="min-w-0 flex-1">
              <p className="font-mono-tabular text-[11px] sm:text-xs text-[#B0947E]">
                UP NEXT IN ROTATION
              </p>
              {nextTrack ? (
                <div className="mt-1.5 sm:mt-2 flex items-center gap-2.5 sm:gap-3">
                  <img
                    src={nextTrack.thumbnailUrl}
                    alt={nextTrack.title}
                    referrerPolicy="no-referrer"
                    className="h-10 w-14 sm:h-12 sm:w-16 rounded object-cover border border-[#C87D4B]/25 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-sm sm:text-lg font-semibold text-[#FAF6EC] truncate">
                      {nextTrack.title}
                    </p>
                    <p className="text-[11px] sm:text-xs text-[#B0947E] truncate">
                      {nextTrack.artist}
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[#E6A972]">
                        {nextTrack.votes} votes
                      </span>
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-xs sm:text-sm text-[#B0947E]">
                  Scan the QR code to add the next anthem
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setQrZoomOpen(true)}
              aria-label="Enlarge guest QR code"
              title="Click to enlarge QR code"
              className="liquid-glass-card group flex items-center gap-2.5 sm:gap-3 rounded-2xl border border-[#C87D4B]/30 p-2 sm:p-3 shrink-0 text-left transition-all hover:border-[#E6A972] hover:bg-white/[0.06] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E6A972]/60"
            >
              <div className="rounded-lg bg-[#FAF6EC] p-1 sm:p-1.5 transition-transform group-hover:scale-105">
                <QRCodeSVG
                  value={guestUrl}
                  size={56}
                  bgColor="#FAF6EC"
                  fgColor="#050505"
                  className="h-12 w-12 sm:h-16 sm:w-16"
                />
              </div>
              <div className="pr-0.5 sm:pr-1">
                <p className="text-[11px] sm:text-xs font-semibold text-[#FAF6EC]">
                  Request &amp; Vote
                </p>
                <p className="font-mono-tabular text-xs sm:text-sm font-bold text-[#E6A972]">
                  {roomCode}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#B0947E] group-hover:text-[#E6A972] transition-colors">
                  <ZoomIn className="h-3 w-3" />
                  <span>Tap to zoom</span>
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Zoomed Guest QR Code Popup Modal */}
      {qrZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed Guest QR Code"
          onClick={() => setQrZoomOpen(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 sm:p-6 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-card relative flex max-h-[92dvh] w-[min(92vw,28rem)] flex-col items-center overflow-y-auto rounded-3xl border border-[#E6A972]/50 p-5 sm:p-7 text-center shadow-[0_32px_96px_rgba(0,0,0,0.9)]"
          >
            <button
              type="button"
              onClick={() => setQrZoomOpen(false)}
              aria-label="Close zoomed QR code"
              className="liquid-glass-btn absolute right-3 top-3 sm:right-4 sm:top-4 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#C87D4B]/35 text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <p className="font-mono-tabular text-[11px] sm:text-xs font-semibold tracking-widest text-[#E6A972]">
              SCAN TO REQUEST &amp; VOTE
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#FAF6EC]">
              ROOM {roomCode}
            </h2>

            <div className="mt-4 sm:mt-6 rounded-2xl bg-[#FAF6EC] p-4 sm:p-5 shadow-xl">
              <QRCodeSVG
                value={guestUrl}
                size={360}
                level="M"
                bgColor="#FAF6EC"
                fgColor="#050505"
                className="h-auto w-[min(68vw,48dvh,360px)] max-w-full"
              />
            </div>

            <p className="mt-4 sm:mt-5 max-w-sm break-all font-mono-tabular text-[11px] sm:text-xs text-[#B0947E]">
              {guestUrl}
            </p>
          </div>
        </div>
      )}

      {/* Live Crowd Reaction Bursts */}
      {reactions.length > 0 && (
        <div className="pointer-events-none fixed bottom-28 right-8 z-20 flex flex-col items-end gap-2">
          {reactions.slice(-4).map((rx) => (
            <div
              key={rx.id}
              className="liquid-glass-card rounded-xl border border-[#C87D4B]/60 px-3.5 py-2 text-xs font-semibold text-[#FAF6EC]"
            >
              <span className="text-[#E6A972]">{rx.label}</span>
              <span className="mx-1.5 text-[#B0947E]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#B0947E]">{rx.sender}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
