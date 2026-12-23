import React from 'react';
import { Disc3, LogIn, LogOut, Monitor, Smartphone, Tv, User } from 'lucide-react';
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
  isAuthenticated: boolean;
  isAuthBusy: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onToggleTvMode: (open: boolean) => void;
  onChangeViewMode: (mode: ConsoleViewMode) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  isTvOpen,
  viewMode,
  profile,
  isAuthenticated,
  isAuthBusy,
  onSelectTab,
  onToggleTvMode,
  onChangeViewMode,
  onSignIn,
  onSignOut,
}) => {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'console', label: 'Console' },
    { id: 'decks', label: 'Decks A/B' },
    { id: 'crates', label: 'Crates' },
    { id: 'guest-preview', label: 'Guest View' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#C87D4B]/20 bg-[#0B0806]/85 backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.45)] pt-safe px-safe">
      <div className="mx-auto flex max-w-[1440px] 2xl:max-w-[1680px] items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-4 sm:px-6">
        {/* Zone 1: CueDrop Logo + Wordmark + Icon-only DJ Console / TV Visualizer toggle */}
        <div className="flex items-center gap-1.5 sm:gap-3.5 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => {
              onToggleTvMode(false);
              onSelectTab('console');
            }}
            className="inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer group rounded-xl px-0.5 sm:px-1 py-0.5 hover:bg-white/[0.04] transition-colors"
          >
            <img
              src="/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png"
              alt="CueDrop logo"
              className="h-9 w-9 sm:h-11 sm:w-11 lg:h-12 lg:w-12 object-contain mix-blend-lighten shrink-0"
            />
            <span className="font-display text-xs sm:text-base font-semibold leading-none tracking-tight text-[#FAF6EC] group-hover:text-[#E6A972] transition-colors">
              CueDrop
            </span>
          </button>

          <div
            role="group"
            aria-label="Switch between DJ Console and TV Visualizer"
            className="liquid-glass-tabs inline-flex items-center gap-0.5 sm:gap-1 rounded-xl border border-[#C87D4B]/28 p-0.5 sm:p-1"
          >
            <button
              type="button"
              onClick={() => onToggleTvMode(false)}
              title="DJ Console"
              aria-label="DJ Console"
              aria-pressed={!isTvOpen}
              className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-all cursor-pointer ${
                !isTvOpen
                  ? 'liquid-glass-tab-active font-semibold'
                  : 'text-[#B0947E] hover:text-[#FAF6EC] hover:bg-white/[0.06]'
              }`}
            >
              <Disc3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleTvMode(true)}
              title="TV Visualizer"
              aria-label="TV Visualizer"
              aria-pressed={isTvOpen}
              className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-all cursor-pointer ${
                isTvOpen
                  ? 'liquid-glass-tab-active font-semibold'
                  : 'text-[#B0947E] hover:text-[#FAF6EC] hover:bg-white/[0.06]'
              }`}
            >
              <Tv className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>

        {/* Zone 2: Clean Copper-Underlined Navigation Links (Desktop view) */}
        {viewMode === 'desktop' && (
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 pb-1.5 pt-1 transition-all cursor-pointer !backdrop-blur-none ${
                  activeTab === item.id
                    ? 'border-[#E6A972] text-[#FAF6EC] font-semibold'
                    : 'border-transparent text-[#B0947E] hover:text-[#FAF6EC]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        {/* Zone 3: Desktop/Mobile View Toggle + Dashboard Sign In / Logout + My Profile */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <div
            role="group"
            aria-label="Switch between Desktop and Mobile Mode"
            className="liquid-glass-tabs inline-flex items-center gap-0.5 sm:gap-1 rounded-xl border border-[#C87D4B]/25 p-0.5 sm:p-1"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('desktop')}
              title="Desktop View"
              aria-label="Desktop View"
              aria-pressed={viewMode === 'desktop'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all cursor-pointer ${
                viewMode === 'desktop'
                  ? 'liquid-glass-tab-active'
                  : 'text-[#B0947E] hover:text-[#FAF6EC] hover:bg-white/[0.06]'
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
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all cursor-pointer ${
                viewMode === 'mobile'
                  ? 'liquid-glass-tab-active'
                  : 'text-[#B0947E] hover:text-[#FAF6EC] hover:bg-white/[0.06]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>

          {!isAuthenticated ? (
            <button
              type="button"
              disabled={isAuthBusy}
              onClick={onSignIn}
              title="Sign in with Google"
              aria-label="Sign in with Google"
              className="liquid-glass-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl border h-8 w-8 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{isAuthBusy ? 'Signing in...' : 'Sign In'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isAuthBusy}
              onClick={onSignOut}
              title="Log out"
              aria-label="Log out"
              className="liquid-glass-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C87D4B]/28 h-8 w-8 sm:h-auto sm:w-auto sm:px-2.5 sm:py-1.5 text-xs font-medium text-[#B0947E] hover:border-[#E6A972]/60 hover:text-[#FAF6EC] transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5 text-[#E6A972] shrink-0" />
              <span className="hidden lg:inline">Log out</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onSelectTab('profile');
            }}
            aria-label="Open My Profile and Saved Playlists"
            className={`liquid-glass-btn inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border p-1 sm:px-2.5 sm:py-1.5 text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'profile'
                ? 'border-[#E6A972]/75 text-[#FAF6EC] shadow-[0_0_20px_rgba(200,125,75,0.22)]'
                : 'border-[#C87D4B]/28 text-[#FAF6EC] hover:border-[#C87D4B]/65'
            }`}
          >
            <span className="h-6 w-6 sm:h-7 sm:w-7 overflow-hidden rounded-full border border-[#C87D4B]/75 bg-[#12100C] shrink-0 flex items-center justify-center">
              {isAuthenticated && profile.avatarUrl ? (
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
            <span className="hidden sm:inline max-w-[115px] truncate">
              {isAuthenticated ? profile.displayName : 'My Profile'}
            </span>
          </button>
        </div>
      </div>

      {/* Compact underline navigation strip on small screens in Desktop mode */}
      {viewMode === 'desktop' && (
        <div className="flex md:hidden items-center justify-around gap-1 overflow-x-auto border-t border-[#C87D4B]/18 px-2 py-1.5 text-[11px] sm:text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`border-b-2 px-2 py-1 whitespace-nowrap shrink-0 transition-all !backdrop-blur-none ${
                activeTab === item.id
                  ? 'border-[#E6A972] text-[#FAF6EC] font-semibold'
                  : 'border-transparent text-[#B0947E] hover:text-[#FAF6EC]'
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
