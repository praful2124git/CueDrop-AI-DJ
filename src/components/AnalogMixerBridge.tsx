import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Disc, Repeat, Scissors, Users, Volume2 } from 'lucide-react';
import type { DeckId } from '../types/dj';

export type AutoDjSourceMode = 'deck-playlists' | 'guest-queue';

interface AnalogMixerBridgeProps {
  activeDeck: DeckId;
  deckAVolume: number;
  deckBVolume: number;
  deckAPlaying: boolean;
  deckBPlaying: boolean;
  crossfader: number;
  masterVolume: number;
  crossfadeSec: number;
  hookOnlyMode: boolean;
  autoDjEnabled: boolean;
  autoDjSource: AutoDjSourceMode;
  isCrossfading: boolean;
  secondsUntilMix: number;
  onChangeCrossfader: (val: number) => void;
  onChangeMasterVolume: (val: number) => void;
  onChangeCrossfadeSec: (sec: number) => void;
  onToggleHookOnly: () => void;
  onToggleAutoDj: () => void;
  onChangeAutoDjSource: (source: AutoDjSourceMode) => void;
  onMixNow: () => void;
}

interface VintageVuDialProps {
  dialId: 'a' | 'b';
  label: string;
  level: number; // 0..1
  isActive: boolean;
}

const VintageVuDial: React.FC<VintageVuDialProps> = ({
  dialId,
  label,
  level,
  isActive,
}) => {
  const clamped = Math.max(0, Math.min(1, level));
  const angleDeg = -42 + clamped * 84;

  const ticks = [
    { deg: -40, text: '-20', red: false },
    { deg: -26, text: '-10', red: false },
    { deg: -12, text: '-5', red: false },
    { deg: 4, text: '-3', red: false },
    { deg: 18, text: '0', red: false },
    { deg: 30, text: '+1', red: true },
    { deg: 41, text: '+3', red: true },
  ];

  const glowId = `vu-glow-${dialId}`;
  const glassId = `vu-glass-${dialId}`;

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#C87D4B]/35 bg-[#050505] p-1.5 shadow-[inset_0_2px_10px_rgba(0,0,0,0.95)]">
      <svg viewBox="0 0 180 104" className="h-[88px] w-full select-none">
        <defs>
          <radialGradient id={glowId} cx="50%" cy="88%" r="78%">
            <stop offset="0%" stopColor={isActive ? '#3D2414' : '#1C120B'} />
            <stop offset="58%" stopColor={isActive ? '#1B1009' : '#12100B'} />
            <stop offset="100%" stopColor="#080705" />
          </radialGradient>
          <linearGradient id={glassId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(230, 169, 114,0.12)" />
            <stop offset="40%" stopColor="rgba(255,255,255,0.02)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.28)" />
          </linearGradient>
        </defs>

        {/* Smoked Obsidian & Warm Gold Backlit Meter Face */}
        <rect
          x="4"
          y="4"
          width="172"
          height="96"
          rx="6"
          fill={`url(#${glowId})`}
          stroke="rgba(200, 125, 75, 0.35)"
          strokeWidth="1.2"
        />

        {/* Curved Gold dB Scale Arc */}
        <path
          d="M 28 70 A 66 66 0 0 1 124 38"
          fill="none"
          stroke="rgba(200, 125, 75, 0.65)"
          strokeWidth="1.4"
        />
        {/* Overload Crimson Arc */}
        <path
          d="M 124 38 A 66 66 0 0 1 152 70"
          fill="none"
          stroke="#C24B3A"
          strokeWidth="2.4"
        />

        {/* Precision Engraved Ticks & Numbers */}
        {ticks.map((t) => {
          const rad = ((t.deg - 90) * Math.PI) / 180;
          const cx = 90;
          const cy = 96;
          const r1 = 62;
          const r2 = 69;
          const rText = 52;
          const x1 = cx + Math.cos(rad) * r1;
          const y1 = cy + Math.sin(rad) * r1;
          const x2 = cx + Math.cos(rad) * r2;
          const y2 = cy + Math.sin(rad) * r2;
          const tx = cx + Math.cos(rad) * rText;
          const ty = cy + Math.sin(rad) * rText;

          return (
            <g key={t.text}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={t.red ? '#C24B3A' : '#C87D4B'}
                strokeWidth={t.red ? '1.6' : '1.2'}
              />
              <text
                x={tx}
                y={ty}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={t.red ? '#E06856' : '#E6A972'}
                fontSize="7.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {t.text}
              </text>
            </g>
          );
        })}

        {/* Channel Engraved Label */}
        <text
          x="90"
          y="67"
          textAnchor="middle"
          fill={isActive ? '#FAF6EC' : '#B0947E'}
          fontSize="10"
          fontWeight="700"
          letterSpacing="1.5"
          fontFamily="Fraunces, Georgia, serif"
        >
          {label}
        </text>
        <text
          x="90"
          y="78"
          textAnchor="middle"
          fill="#C87D4B"
          fontSize="6.5"
          fontWeight="600"
          letterSpacing="1.2"
          fontFamily="JetBrains Mono, monospace"
        >
          VU · dB
        </text>

        {/* Precision Gold Needle */}
        <g
          transform={`rotate(${angleDeg} 90 96)`}
          style={{ transition: 'transform 90ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        >
          <line
            x1="90"
            y1="96"
            x2="90"
            y2="24"
            stroke="#E6A972"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <line
            x1="90"
            y1="38"
            x2="90"
            y2="24"
            stroke="#C24B3A"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>

        {/* Milled Gold Pivot Cap */}
        <circle cx="90" cy="96" r="8" fill="#12100C" stroke="#C87D4B" strokeWidth="1.3" />
        <circle cx="90" cy="96" r="3" fill="#E6A972" />

        {/* Subtle Glass Reflection Overlay */}
        <rect
          x="4"
          y="4"
          width="172"
          height="96"
          rx="6"
          fill={`url(#${glassId})`}
        />
      </svg>
    </div>
  );
};

export const AnalogMixerBridge: React.FC<AnalogMixerBridgeProps> = ({
  activeDeck,
  deckAVolume,
  deckBVolume,
  deckAPlaying,
  deckBPlaying,
  crossfader,
  masterVolume,
  crossfadeSec,
  hookOnlyMode,
  autoDjEnabled,
  autoDjSource,
  isCrossfading,
  secondsUntilMix,
  onChangeCrossfader,
  onChangeMasterVolume,
  onChangeCrossfadeSec,
  onToggleHookOnly,
  onToggleAutoDj,
  onChangeAutoDjSource,
  onMixNow,
}) => {
  const [pulseTick, setPulseTick] = useState(0);

  useEffect(() => {
    if (!deckAPlaying && !deckBPlaying) {
      setPulseTick(0);
      return;
    }
    const id = setInterval(() => {
      setPulseTick((t) => t + 1);
    }, 105);
    return () => clearInterval(id);
  }, [deckAPlaying, deckBPlaying]);

  const waveA = deckAPlaying
    ? 0.56 + 0.32 * Math.abs(Math.sin(pulseTick * 0.55)) + 0.1 * Math.cos(pulseTick * 1.1)
    : 0.04;
  const waveB = deckBPlaying
    ? 0.56 + 0.32 * Math.abs(Math.cos(pulseTick * 0.48)) + 0.1 * Math.sin(pulseTick * 0.95)
    : 0.04;

  const levelA = Math.min(0.96, (deckAVolume / 100) * waveA);
  const levelB = Math.min(0.96, (deckBVolume / 100) * waveB);

  const ledSegments = 12;

  return (
    <section
      aria-label="Analog Mixer Bridge"
      className="copper-bezel flex h-full flex-col justify-between rounded-xl border border-[#C87D4B]/35 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
    >
      {/* Top Engraved Gold Plate Header */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between border-b border-[#C87D4B]/20 pb-3">
          <div>
            <span className="font-display text-sm font-semibold tracking-wide text-[#FAF6EC]">
              Master Console
            </span>
            <p className="font-mono-tabular text-[10px] tracking-widest text-[#B0947E]">
              DUAL-DECK ANALOG BRIDGE
            </p>
          </div>
          <span className="font-mono-tabular rounded border border-[#C87D4B]/35 bg-[#050505] px-2.5 py-1 text-xs font-medium text-[#E6A972]">
            {isCrossfading
              ? 'Crossfading'
              : autoDjEnabled && (deckAPlaying || deckBPlaying)
              ? `Next mix · ${secondsUntilMix}s`
              : `Deck ${activeDeck} Live`}
          </span>
        </div>

        {/* Precision Backlit Twin VU Meters */}
        <div className="grid grid-cols-2 gap-2.5">
          <VintageVuDial
            dialId="a"
            label="DECK A"
            level={levelA}
            isActive={deckAPlaying && deckAVolume > 5}
          />
          <VintageVuDial
            dialId="b"
            label="DECK B"
            level={levelB}
            isActive={deckBPlaying && deckBVolume > 5}
          />
        </div>

        {/* Segmented Peak Bar Telemetry */}
        <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-[#C87D4B]/18 bg-[#050505] px-2.5 py-2">
          {[
            { id: 'A', lvl: levelA, vol: deckAVolume },
            { id: 'B', lvl: levelB, vol: deckBVolume },
          ].map((ch) => {
            const litCount = Math.round(ch.lvl * ledSegments);
            return (
              <div key={ch.id} className="space-y-1">
                <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#B0947E]">
                  <span>CH {ch.id}</span>
                  <span className="text-[#E6A972]">{ch.vol}%</span>
                </div>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: ledSegments }).map((_, idx) => {
                    const isLit = idx < litCount;
                    const color =
                      idx >= 10
                        ? 'bg-[#C24B3A]'
                        : idx >= 7
                        ? 'bg-[#E6A972]'
                        : 'bg-[#C87D4B]';
                    return (
                      <div
                        key={idx}
                        className={`h-1.5 flex-1 rounded-[1px] transition-opacity duration-75 ${
                          isLit ? color : 'bg-[#1D1912] opacity-60'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tactile Mode Rockers + Auto-DJ Source */}
      <div className="my-4 space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onToggleHookOnly}
            className={`flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-all cursor-pointer ${
              hookOnlyMode
                ? 'border-[#C87D4B]/75 bg-[#18140C] text-[#FAF6EC] shadow-[inset_0_1px_0_rgba(230, 169, 114,0.2)]'
                : 'border-[#C87D4B]/15 bg-[#070605] text-[#B0947E] hover:text-[#FAF6EC]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Scissors className="h-3.5 w-3.5 text-[#E6A972]" />
              <span>Hook-Only</span>
            </span>
            <span className="text-[11px] opacity-80">
              {hookOnlyMode ? 'Peak chorus cuts' : 'Full track play'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoDj}
            className={`flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-all cursor-pointer ${
              autoDjEnabled
                ? 'border-[#C87D4B]/75 bg-[#18140C] text-[#FAF6EC] shadow-[inset_0_1px_0_rgba(230, 169, 114,0.2)]'
                : 'border-[#C87D4B]/15 bg-[#070605] text-[#B0947E] hover:text-[#FAF6EC]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Repeat className="h-3.5 w-3.5 text-[#E6A972]" />
              <span>Auto-DJ</span>
            </span>
            <span className="text-[11px] opacity-80">
              {autoDjEnabled ? 'Continuous fade' : 'Manual control'}
            </span>
          </button>
        </div>

        {/* Auto-DJ Rotation Source Selector */}
        <div className="flex items-center justify-between rounded-lg border border-[#C87D4B]/18 bg-[#050505] p-1 text-[11px]">
          <button
            type="button"
            onClick={() => onChangeAutoDjSource('deck-playlists')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
              autoDjSource === 'deck-playlists'
                ? 'bg-[#1D180F] text-[#E6A972] border border-[#C87D4B]/40'
                : 'text-[#B0947E] hover:text-[#FAF6EC]'
            }`}
          >
            <Disc className="h-3 w-3" />
            <span>Decks A↔B Lists</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeAutoDjSource('guest-queue')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
              autoDjSource === 'guest-queue'
                ? 'bg-[#1D180F] text-[#E6A972] border border-[#C87D4B]/40'
                : 'text-[#B0947E] hover:text-[#FAF6EC]'
            }`}
          >
            <Users className="h-3 w-3" />
            <span>Live Queue</span>
          </button>
        </div>
      </div>

      {/* Fade Overlap & Master Gain */}
      <div className="space-y-3 border-t border-[#C87D4B]/18 pt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#B0947E]">Crossfade Curve</span>
          <div className="flex items-center gap-1 rounded-md border border-[#C87D4B]/20 bg-[#050505] p-0.5">
            {[3, 5, 8].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChangeCrossfadeSec(sec)}
                className={`font-mono-tabular rounded px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                  crossfadeSec === sec
                    ? 'bg-[#C87D4B] font-semibold text-[#050505]'
                    : 'text-[#B0947E] hover:text-[#FAF6EC]'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <Volume2 className="h-4 w-4 shrink-0 text-[#C87D4B]" />
          <input
            type="range"
            min={0}
            max={100}
            value={masterVolume}
            onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
            aria-label="Master Volume"
            className="w-full accent-[#C87D4B] cursor-pointer"
          />
          <span className="font-mono-tabular w-9 text-right text-[#FAF6EC]">
            {masterVolume}%
          </span>
        </div>
      </div>

      {/* Milled Gold Horizontal Crossfader & Mix Trigger */}
      <div className="mt-4 space-y-3 border-t border-[#C87D4B]/18 pt-4">
        <div className="flex items-center justify-between font-mono-tabular text-[11px] font-semibold text-[#B0947E]">
          <span className={crossfader < 50 ? 'text-[#E6A972]' : ''}>DECK A</span>
          <span className="tracking-widest text-[10px]">FADER</span>
          <span className={crossfader > 50 ? 'text-[#E6A972]' : ''}>DECK B</span>
        </div>

        <div className="relative py-1">
          <div
            className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-[#C87D4B]/35"
            aria-hidden="true"
          />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(crossfader)}
            onChange={(e) => onChangeCrossfader(Number(e.target.value))}
            aria-label="Deck A to Deck B Crossfader"
            className="analog-fader relative z-10 w-full"
          />
        </div>

        <button
          type="button"
          onClick={onMixNow}
          disabled={isCrossfading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#C87D4B]/60 bg-gradient-to-b from-[#1F1A10] to-[#110E08] px-4 py-2.5 text-sm font-semibold text-[#FAF6EC] shadow-sm hover:from-[#C87D4B] hover:to-[#9A5A31] hover:text-[#050505] transition-all cursor-pointer disabled:opacity-50"
        >
          <ArrowLeftRight className="h-4 w-4" />
          <span>{isCrossfading ? 'Transitioning...' : 'Mix to Next Hook'}</span>
        </button>
      </div>
    </section>
  );
};
