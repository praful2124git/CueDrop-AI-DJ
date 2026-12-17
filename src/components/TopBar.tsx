import React from 'react';
import { Disc3, Monitor, Smartphone, Tv, User } from 'lucide-react';
import type { UserProfile } from '../types/dj';

export type ActiveTab =
  | 'console'
  | 'decks'
  | 'crates'
  | 'guest-preview'
  | 'profile';

export type ConsoleViewMode = 'desktop' | 'mobile';

interface TopBarProps {
  activeTab: ActiveTab;
  isTvOpen: boolean;
  viewMode: ConsoleViewMode;
  profile: UserProfile;
  onSelectTab: (tab: ActiveTab) => void;
  onToggleTvMode: (open: boolean) => void;
  onChangeViewMode: (mode: ConsoleViewMode) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  isTvOpen,
  viewMode,
  profile,
  onSelectTab,
  onToggleTvMode,
  onChangeViewMode,
}) => {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'console', label: 'Console' },
    { id: 'decks', label: 'Decks A/B' },
    { id: 'crates', label: 'Crates' },
    { id: 'guest-preview', label: 'Guest View' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#C87D4B]/22 bg-[#050505]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Zone 1: CueDrop Logo + Wordmark + Icon-only DJ Console / TV Visualizer toggle */}
        <div className="flex items-center gap-3.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onToggleTvMode(false);
              onSelectTab('console');
            }}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <img
              src="/assets/aistudio/image_2f6e878a.png"
              alt="CueDrop logo"
              className="h-9 w-9 rounded-full object-cover border border-[#C87D4B]/65 shadow-[0_0_12px_rgba(200, 125, 75,0.2)]"
            />
            <span className="font-display text-2xl font-semibold tracking-tight text-[#FAF6EC] group-hover:text-[#E6A972] transition-colors">
              CueDrop
            </span>
          </button>

          <div
            role="group"
            aria-label="Switch between DJ Console and TV Visualizer"
            className="inline-flex items-center gap-1 rounded-lg border border-[#C87D4B]/28 bg-[#0B0A08] p-1"
          >
            <button
              type="button"
              onClick={() => onToggleTvMode(false)}
              title="DJ Console"
              aria-label="DJ Console"
              aria-pressed={!isTvOpen}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                !isTvOpen
                  ? 'bg-[#C87D4B] text-[#050505] shadow-sm'
                  : 'text-[#B0947E] hover:text-[#FAF6EC]'
              }`}
            >
              <Disc3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleTvMode(true)}
              title="TV Visualizer"
              aria-label="TV Visualizer"
              aria-pressed={isTvOpen}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                isTvOpen
                  ? 'bg-[#C87D4B] text-[#050505] shadow-sm'
                  : 'text-[#B0947E] hover:text-[#FAF6EC]'
              }`}
            >
              <Tv className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zone 2: Clean single-line navigation tabs (Desktop view) */}
        {viewMode === 'desktop' && (
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'border-[#C87D4B] text-[#FAF6EC]'
                    : 'border-transparent text-[#B0947E] hover:text-[#FAF6EC]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        {/* Zone 3: Desktop/Mobile View Toggle + Top-Right Profile Section */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Switch between Desktop and Mobile Mode"
            className="inline-flex items-center gap-1 rounded-lg border border-[#C87D4B]/25 bg-[#0B0A08] p-1"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('desktop')}
              title="Desktop View"
              aria-label="Desktop View"
              aria-pressed={viewMode === 'desktop'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                viewMode === 'desktop'
                  ? 'bg-[#C87D4B] text-[#050505] shadow-sm'
                  : 'text-[#B0947E] hover:text-[#FAF6EC]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('mobile')}
              title="Mobile Mode"
              aria-label="Mobile Mode"
              aria-pressed={viewMode === 'mobile'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                viewMode === 'mobile'
                  ? 'bg-[#C87D4B] text-[#050505] shadow-sm'
                  : 'text-[#B0947E] hover:text-[#FAF6EC]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectTab('profile');
            }}
            aria-label="Open Profile and Saved Playlists"
            className={`inline-flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'profile'
                ? 'border-[#C87D4B] bg-[#18140C] text-[#FAF6EC]'
                : 'border-[#C87D4B]/25 bg-[#0B0A08] text-[#FAF6EC] hover:border-[#C87D4B]/65'
            }`}
          >
            <span className="h-7 w-7 overflow-hidden rounded-full border border-[#C87D4B]/75 bg-[#12100C] shrink-0 flex items-center justify-center">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-3.5 w-3.5 text-[#E6A972]" />
              )}
            </span>
            <span className="hidden sm:inline max-w-[120px] truncate">
              {profile.displayName}
            </span>
          </button>
        </div>
      </div>

      {/* Compact navigation strip on small screens in Desktop mode */}
      {viewMode === 'desktop' && (
        <div className="flex md:hidden items-center justify-around border-t border-[#C87D4B]/15 px-2 py-2 text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-2 py-1 whitespace-nowrap ${
                activeTab === item.id ? 'text-[#E6A972]' : 'text-[#B0947E]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
