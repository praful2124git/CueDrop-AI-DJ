import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Disc3,
  Edit3,
  FolderOpen,
  ListPlus,
  Lock,
  LogIn,
  LogOut,
  Play,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { CURATED_CRATES } from '../data/curatedCrates';
import { MAX_CLOUD_PROFILES } from '../firebase';
import type {
  GenreId,
  SavedPlaylist,
  TrackItem,
  UserCustomCrate,
  UserProfile,
} from '../types/dj';
import { formatSeconds } from '../utils/time';

interface ProfilePlaylistsViewProps {
  sectionFocus: 'profile' | 'playlists';
  isAuthenticated: boolean;
  isAuthBusy: boolean;
  authError: string | null;
  userEmail: string | null;
  cloudProfileCount: number | null;
  profile: UserProfile;
  playlists: SavedPlaylist[];
  customCrates: UserCustomCrate[];
  currentRotationTracks: TrackItem[];
  isSavingProfile: boolean;
  isSavingPlaylist: boolean;
  onSignIn: () => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<{ ok: boolean; error?: string }>;
  onSaveProfile: (updates: {
    displayName: string;
    bio: string;
    avatarUrl: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSavePlaylist: (
    name: string,
    description: string,
    tracks: TrackItem[]
  ) => Promise<{ ok: boolean; error?: string }>;
  onRenamePlaylist: (
    playlistId: string,
    name: string,
    description?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeletePlaylist: (playlistId: string) => Promise<boolean>;
  onLoadPlaylistToConsole: (playlist: SavedPlaylist) => void;
  onAppendPlaylistToQueue: (playlist: SavedPlaylist) => void;
  onLoadCrateToConsole: (genre: GenreId, tracks: TrackItem[]) => void;
  onDeleteCustomCrate: (crateId: string) => Promise<boolean>;
  onToast: (msg: string) => void;
}

const PRESET_AVATARS = CURATED_CRATES.map((crate) => ({
  id: crate.id,
  label: crate.name,
  url: crate.coverImage,
}));

function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Please choose a PNG, JPEG, WebP, or GIF image.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 224;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

        let quality = 0.84;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 112000 && quality > 0.35) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 118000) {
          reject(new Error('Image is too large even after compression.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const ProfilePlaylistsView: React.FC<ProfilePlaylistsViewProps> = ({
  sectionFocus,
  isAuthenticated,
  isAuthBusy,
  authError,
  userEmail,
  cloudProfileCount,
  profile,
  playlists,
  customCrates,
  currentRotationTracks,
  isSavingProfile,
  isSavingPlaylist,
  onSignIn,
  onSignOut,
  onDeleteAccount,
  onSaveProfile,
  onSavePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onLoadPlaylistToConsole,
  onAppendPlaylistToQueue,
  onLoadCrateToConsole,
  onDeleteCustomCrate,
  onToast,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [roomCodeCopied, setRoomCodeCopied] = useState(false);

  const [playlistName, setPlaylistName] = useState('');
  const [playlistDesc, setPlaylistDesc] = useState('');
  const [playlistError, setPlaylistError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setBio(profile.bio);
    setAvatarUrl(profile.avatarUrl);
  }, [profile]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileError(null);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to process image.'
      );
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setProfileError('Display name is required.');
      return;
    }
    const result = await onSaveProfile({
      displayName: trimmedName,
      bio: bio.trim(),
      avatarUrl,
    });
    if (!result.ok) {
      setProfileError(result.error || 'Could not save profile.');
      return;
    }
    setProfileSaved(true);
    onToast('My Profile synced to cloud');
    setTimeout(() => setProfileSaved(false), 2200);
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlaylistError(null);
    const trimmed = playlistName.trim();
    if (!trimmed) {
      setPlaylistError('Give your saved playlist a name.');
      return;
    }
    if (currentRotationTracks.length === 0) {
      setPlaylistError('Queue or load at least one track before saving.');
      return;
    }
    const res = await onSavePlaylist(
      trimmed,
      playlistDesc.trim(),
      currentRotationTracks
    );
    if (!res.ok) {
      setPlaylistError(res.error || 'Could not save playlist.');
      return;
    }
    setPlaylistName('');
    setPlaylistDesc('');
    onToast(`Saved "${trimmed}" (${currentRotationTracks.length} tracks)`);
  };

  const handleSaveRename = async (playlistId: string) => {
    const clean = editingName.trim();
    if (!clean) return;
    const res = await onRenamePlaylist(playlistId, clean);
    if (res.ok) {
      setEditingId(null);
      onToast('Playlist renamed');
    }
  };

  // Unauthenticated Gate: OAuth-Only Profile Creation & Cross-Device Access
  if (!isAuthenticated) {
    return (
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <section
          aria-label="My Profile Social Login"
          className="liquid-glass-card rounded-2xl border border-[#E6A972]/45 p-6 lg:col-span-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#C87D4B]/18 pb-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
                My Profile
              </h2>
              <p className="mt-0.5 text-xs text-[#B0947E]">
                OAuth social sign-in required for cloud profiles, playlists &amp; crates
              </p>
            </div>
            <User className="h-5 w-5 text-[#E6A972]" />
          </div>

          <div className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/24 p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#C87D4B]/55 bg-[#12100C]">
                <Lock className="h-6 w-6 text-[#E6A972]" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#FAF6EC]">
                  Sign in with Google
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[#B0947E]">
                  Profiles are created exclusively via Google OAuth (up to{' '}
                  {MAX_CLOUD_PROFILES} profiles). Log in on any device to access your
                  DJ profile, saved playlists, and custom crates.
                </p>
              </div>
            </div>

            {authError && (
              <p className="rounded-xl border border-[#C24B3A]/45 bg-[#C24B3A]/10 px-3.5 py-2.5 text-xs font-medium text-[#F4A79D]">
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={isAuthBusy}
              onClick={() => void onSignIn()}
              className="liquid-glass-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-all cursor-pointer disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              <span>
                {isAuthBusy ? 'Connecting Google Account...' : 'Sign in with Google'}
              </span>
            </button>
          </div>
        </section>

        <section
          aria-label="Saved Playlists & Crates Locked"
          className="liquid-glass-card rounded-2xl border border-[#C87D4B]/26 p-6 lg:col-span-6 flex flex-col justify-between space-y-5"
        >
          <div className="border-b border-[#C87D4B]/18 pb-4">
            <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              Saved Playlists &amp; Crates
            </h2>
            <p className="mt-0.5 text-xs text-[#B0947E]">
              Your sets and custom YouTube hooks sync automatically across devices
            </p>
          </div>

          <div className="py-8 text-center space-y-3">
            <Disc3 className="mx-auto h-10 w-10 text-[#C87D4B]/70" />
            <p className="text-sm font-medium text-[#FAF6EC]">
              Sign in to unlock your cloud library
            </p>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-[#B0947E]">
              Once signed in with Google, every playlist and custom crate you save
              follows your account on desktop, tablet, or phone.
            </p>
          </div>

          <button
            type="button"
            disabled={isAuthBusy}
            onClick={() => void onSignIn()}
            className="liquid-glass-btn inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#C87D4B]/45 px-4 py-2.5 text-xs font-semibold text-[#FAF6EC] hover:border-[#E6A972] transition-all cursor-pointer disabled:opacity-50"
          >
            <LogIn className="h-3.5 w-3.5 text-[#E6A972]" />
            <span>Continue with Google</span>
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      {/* Left: My Profile (OAuth Account + Profile Editor) */}
      <section
        aria-label="My Profile"
        className={`liquid-glass-card rounded-2xl border p-6 lg:col-span-5 ${
          sectionFocus === 'profile'
            ? 'border-[#E6A972]/55'
            : 'border-[#C87D4B]/26'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#C87D4B]/18 pb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              My Profile
            </h2>
            <p className="mt-0.5 text-xs text-[#B0947E]">
              {userEmail ? userEmail : 'Google OAuth synced'}
              {typeof cloudProfileCount === 'number'
                ? ` · ${cloudProfileCount}/${MAX_CLOUD_PROFILES} slots`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isAuthBusy}
              onClick={() => void onSignIn()}
              title="Switch Google account"
              className="liquid-glass-btn inline-flex items-center gap-1 rounded-xl border border-[#C87D4B]/30 px-2.5 py-1.5 text-[11px] font-medium text-[#FAF6EC] hover:border-[#E6A972] transition-all cursor-pointer disabled:opacity-50"
            >
              <LogIn className="h-3 w-3 text-[#E6A972]" />
              <span>Switch</span>
            </button>
            <button
              type="button"
              disabled={isAuthBusy}
              onClick={() => {
                void onSignOut();
                onToast('Logged out of CueDrop');
              }}
              className="liquid-glass-btn inline-flex items-center gap-1 rounded-xl border border-[#C87D4B]/30 px-2.5 py-1.5 text-[11px] font-medium text-[#FAF6EC] hover:border-[#C24B3A] hover:text-[#F4A79D] transition-all cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-3 w-3 text-[#E6A972]" />
              <span>Log out</span>
            </button>
          </div>
        </div>

        {authError && (
          <p className="mt-4 rounded-xl border border-[#C24B3A]/45 bg-[#C24B3A]/10 px-3 py-2 text-xs text-[#F4A79D]">
            {authError}
          </p>
        )}

        {/* Live Profile Preview Banner */}
        <div className="liquid-glass-subcard mt-5 flex items-center gap-4 rounded-xl border border-[#C87D4B]/22 p-4">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-[#C87D4B]/80 bg-[#12100C]">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName || 'DJ Avatar'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Disc3 className="h-8 w-8 text-[#B0947E]" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-semibold text-[#FAF6EC] truncate">
              {displayName.trim() || 'Selector DJ'}
            </p>
            <p className="mt-1 text-xs text-[#B0947E] line-clamp-2">
              {bio.trim() || 'No bio added yet.'}
            </p>
            <p className="mt-1.5 font-mono-tabular text-[11px] text-[#E6A972]">
              {playlists.length} playlists · {customCrates.length} crates
            </p>
          </div>
        </div>

        {profile.roomCode && (
          <div className="liquid-glass-subcard mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#E6A972]/30 px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#E6A972]" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#B0947E]">
                  Permanent Room Code
                </p>
                <p className="font-mono-tabular text-base font-bold tracking-wider text-[#E6A972]">
                  Room {profile.roomCode}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!profile.roomCode) return;
                try {
                  await navigator.clipboard.writeText(profile.roomCode);
                  setRoomCodeCopied(true);
                  onToast(`Copied permanent Room ${profile.roomCode}`);
                  setTimeout(() => setRoomCodeCopied(false), 2000);
                } catch {
                  onToast(`Room code: ${profile.roomCode}`);
                }
              }}
              className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/35 px-3 py-1.5 text-[11px] font-medium text-[#FAF6EC] hover:border-[#E6A972] transition-all cursor-pointer shrink-0"
            >
              {roomCodeCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#E6A972]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#E6A972]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        )}

        <form onSubmit={handleProfileSubmit} className="mt-5 space-y-5">
          {/* Avatar Selection & Upload */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#B0947E]">
                Avatar Artwork
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/45 px-3 py-1.5 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972] transition-all cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#E6A972]" />
                <span>Upload Photo</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              {PRESET_AVATARS.map((preset) => {
                const selected = avatarUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAvatarUrl(preset.url)}
                    title={`Select ${preset.label} avatar`}
                    className={`relative aspect-square overflow-hidden rounded-lg border transition-transform hover:-translate-y-0.5 cursor-pointer ${
                      selected
                        ? 'border-2 border-[#C87D4B]'
                        : 'border-[#C87D4B]/20 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Display Name */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="profile-display-name"
                className="text-xs font-medium text-[#B0947E]"
              >
                Display Name
              </label>
              <span className="font-mono-tabular text-[11px] text-[#B0947E]">
                {displayName.length}/40
              </span>
            </div>
            <input
              id="profile-display-name"
              type="text"
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. DJ Aarav"
              className="liquid-glass-subcard w-full rounded-xl border border-[#C87D4B]/28 px-3.5 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none"
            />
          </div>

          {/* Short Bio */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="profile-bio"
                className="text-xs font-medium text-[#B0947E]"
              >
                Short Bio
              </label>
              <span className="font-mono-tabular text-[11px] text-[#B0947E]">
                {bio.length}/180
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={180}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell party guests your signature crates and vibe..."
              className="liquid-glass-subcard w-full resize-none rounded-xl border border-[#C87D4B]/28 px-3.5 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none"
            />
          </div>

          {profileError && (
            <p className="text-xs font-medium text-[#C24B3A]">{profileError}</p>
          )}

          <button
            type="submit"
            disabled={isSavingProfile}
            className="liquid-glass-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all cursor-pointer disabled:opacity-50"
          >
            {profileSaved ? (
              <>
                <Check className="h-4 w-4" />
                <span>Profile Saved</span>
              </>
            ) : (
              <span>{isSavingProfile ? 'Saving...' : 'Save Profile'}</span>
            )}
          </button>
        </form>

        {/* Delete Profile Slot */}
        <div className="mt-5 border-t border-[#C87D4B]/18 pt-4">
          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="text-xs text-[#B0947E] hover:text-[#C24B3A] transition-colors cursor-pointer"
            >
              Delete cloud profile &amp; free slot
            </button>
          ) : (
            <div className="liquid-glass-subcard rounded-xl border border-[#C24B3A]/45 p-3 space-y-2.5">
              <p className="text-xs text-[#FAF6EC]">
                Remove your profile, playlists, and crates from the cloud?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAuthBusy}
                  onClick={async () => {
                    const res = await onDeleteAccount();
                    if (res.ok) {
                      setConfirmDeleteOpen(false);
                      onToast('Cloud profile deleted');
                    }
                  }}
                  className="rounded-lg border border-[#C24B3A]/70 bg-[#C24B3A]/20 px-3 py-1.5 text-xs font-semibold text-[#F4A79D] hover:bg-[#C24B3A]/35 cursor-pointer disabled:opacity-50"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="text-xs text-[#B0947E] hover:text-[#FAF6EC] cursor-pointer px-2 py-1"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right: Saved Party Playlists & Synced Custom Crates */}
      <section
        aria-label="Saved Party Playlists and Crates"
        className={`liquid-glass-card rounded-2xl border p-6 lg:col-span-7 space-y-6 ${
          sectionFocus === 'playlists'
            ? 'border-[#E6A972]/55'
            : 'border-[#C87D4B]/26'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C87D4B]/18 pb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              Saved Party Playlists
            </h2>
            <p className="mt-0.5 text-xs text-[#B0947E]">
              Synced across every device signed into your Google profile
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[#E6A972]">
            {currentRotationTracks.length} tracks in live rotation
          </span>
        </div>

        {/* Save Active Queue Form */}
        <form
          onSubmit={handleCreatePlaylist}
          className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/22 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FAF6EC]">
            <BookmarkPlus className="h-4 w-4 text-[#E6A972]" />
            <span>Save Current Console Queue as Playlist</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              maxLength={60}
              value={playlistName}
              onChange={(e) => setPlaylistName(e.target.value)}
              placeholder="Playlist name (e.g. Rooftop Sangeet Mix)"
              className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none"
            />
            <input
              type="text"
              maxLength={160}
              value={playlistDesc}
              onChange={(e) => setPlaylistDesc(e.target.value)}
              placeholder="Short note (optional)"
              className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#B0947E]">
              Captures all {currentRotationTracks.length} tracks with their exact hook windows.
            </p>
            <button
              type="submit"
              disabled={isSavingPlaylist || currentRotationTracks.length === 0}
              className="liquid-glass-btn-primary inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-40"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>{isSavingPlaylist ? 'Saving...' : 'Save Playlist'}</span>
            </button>
          </div>

          {playlistError && (
            <p className="text-xs font-medium text-[#C24B3A]">{playlistError}</p>
          )}
        </form>

        {/* Saved Playlists List */}
        <div className="divide-y divide-[rgba(200,125,75,0.12)]">
          {playlists.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-[#FAF6EC]">
                No saved playlists yet
              </p>
              <p className="mt-1 text-xs text-[#B0947E]">
                Load a crate or add custom YouTube hooks, then save your setlist above to access it on any device.
              </p>
            </div>
          ) : (
            playlists.map((playlist) => {
              const totalHookSec = playlist.tracks.reduce(
                (acc, t) => acc + Math.max(10, t.hookEndSec - t.hookStartSec),
                0
              );
              const isEditing = editingId === playlist.id;
              return (
                <div key={playlist.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={60}
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            className="rounded-md border border-[#C87D4B] bg-[#050505] px-2.5 py-1 text-sm text-[#FAF6EC] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(playlist.id)}
                            className="liquid-glass-btn-primary rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-xs text-[#B0947E] hover:text-[#FAF6EC] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <h3 className="font-display text-lg font-semibold text-[#FAF6EC] truncate">
                          {playlist.name}
                        </h3>
                      )}
                      <p className="mt-0.5 text-xs text-[#B0947E]">
                        <span className="font-mono-tabular text-[#E6A972]">
                          {playlist.tracks.length} tracks
                        </span>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-tabular">
                          {formatSeconds(totalHookSec)} hook runtime
                        </span>
                        {playlist.description ? (
                          <>
                            <span className="mx-1.5" aria-hidden="true">
                              ·
                            </span>
                            <span>{playlist.description}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadPlaylistToConsole(playlist)}
                        className="liquid-glass-btn-primary inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        <span>Play Set</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAppendPlaylistToQueue(playlist)}
                        className="liquid-glass-btn inline-flex items-center gap-1 rounded-xl border border-[#C87D4B]/28 px-2.5 py-1.5 text-xs text-[#FAF6EC] hover:border-[#E6A972] transition-all cursor-pointer"
                      >
                        <ListPlus className="h-3.5 w-3.5 text-[#E6A972]" />
                        <span>+ Queue</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(playlist.id);
                          setEditingName(playlist.name);
                        }}
                        aria-label={`Rename ${playlist.name}`}
                        className="liquid-glass-btn rounded-xl border border-[#C87D4B]/24 p-1.5 text-[#B0947E] hover:text-[#FAF6EC] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await onDeletePlaylist(playlist.id);
                          if (ok) onToast(`Removed "${playlist.name}"`);
                        }}
                        aria-label={`Delete ${playlist.name}`}
                        className="liquid-glass-btn rounded-xl border border-[#C87D4B]/24 p-1.5 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#B0947E]">
                    {playlist.tracks.slice(0, 4).map((t, i) => (
                      <span key={`${playlist.id}-${t.id}-${i}`} className="truncate max-w-[200px]">
                        {i > 0 && <span className="mr-2 opacity-50">·</span>}
                        {t.title}
                      </span>
                    ))}
                    {playlist.tracks.length > 4 && (
                      <span className="font-mono-tabular text-[#E6A972]">
                        +{playlist.tracks.length - 4} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Synced Custom Crates */}
        <div className="border-t border-[#C87D4B]/18 pt-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-[#E6A972]" />
              <h3 className="font-display text-lg font-semibold text-[#FAF6EC]">
                Saved Custom Crates
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-[#B0947E]">
              {customCrates.length} crates
            </span>
          </div>

          {customCrates.length === 0 ? (
            <p className="text-xs text-[#B0947E]">
              No custom crates saved yet. Create one from "+ Add Custom Hook" in Crates to sync it across devices.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {customCrates.map((crate) => (
                <div
                  key={crate.id}
                  className="liquid-glass-subcard flex items-center justify-between gap-3 rounded-xl border border-[#C87D4B]/24 p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={crate.coverImage || '/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png'}
                      alt={crate.name}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 rounded-lg object-cover border border-[#C87D4B]/30 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#FAF6EC] truncate">
                        {crate.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-[#B0947E]">
                        {crate.tracks.length}{' '}
                        {crate.tracks.length === 1 ? 'hook' : 'hooks'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={crate.tracks.length === 0}
                      onClick={() => onLoadCrateToConsole(crate.id, crate.tracks)}
                      className="liquid-glass-btn-primary inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <Play className="h-3 w-3" />
                      <span>Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await onDeleteCustomCrate(crate.id);
                        if (ok) onToast(`Deleted "${crate.name}" crate`);
                      }}
                      aria-label={`Delete ${crate.name}`}
                      className="liquid-glass-btn rounded-lg border border-[#C87D4B]/24 p-1.5 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
