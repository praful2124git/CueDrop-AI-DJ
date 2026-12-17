import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Disc3,
  Edit3,
  ListPlus,
  Play,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { CURATED_CRATES } from '../data/curatedCrates';
import type { SavedPlaylist, TrackItem, UserProfile } from '../types/dj';
import { formatSeconds } from '../utils/time';

interface ProfilePlaylistsViewProps {
  sectionFocus: 'profile' | 'playlists';
  profile: UserProfile;
  playlists: SavedPlaylist[];
  currentRotationTracks: TrackItem[];
  isSavingProfile: boolean;
  isSavingPlaylist: boolean;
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
        const size = 256;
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
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const ProfilePlaylistsView: React.FC<ProfilePlaylistsViewProps> = ({
  sectionFocus,
  profile,
  playlists,
  currentRotationTracks,
  isSavingProfile,
  isSavingPlaylist,
  onSaveProfile,
  onSavePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onLoadPlaylistToConsole,
  onAppendPlaylistToQueue,
  onToast,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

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
    onToast('Selector profile saved');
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

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      {/* Left: DJ Profile Customizer */}
      <section
        aria-label="Selector Profile"
        className={`rounded-xl border bg-[#0B0A08] p-6 lg:col-span-5 shadow-[0_18px_45px_rgba(0,0,0,0.65)] ${
          sectionFocus === 'profile'
            ? 'border-[#C87D4B]/55'
            : 'border-[#C87D4B]/22'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#C87D4B]/16 pb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              Selector Profile
            </h2>
            <p className="mt-0.5 text-xs text-[#B0947E]">
              Customize your DJ identity for party rooms, requests, and saved sets
            </p>
          </div>
          <User className="h-5 w-5 text-[#E6A972]" />
        </div>

        {/* Live Profile Preview Banner */}
        <div className="mt-5 flex items-center gap-4 rounded-xl border border-[#C87D4B]/20 bg-[#050505] p-4">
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
              {playlists.length} saved{' '}
              {playlists.length === 1 ? 'playlist' : 'playlists'}
            </p>
          </div>
        </div>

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
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C87D4B]/50 bg-[#12100C] px-2.5 py-1 text-xs font-medium text-[#FAF6EC] hover:border-[#C87D4B] transition-colors cursor-pointer"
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
              className="w-full rounded-lg border border-[#C87D4B]/25 bg-[#050505] px-3.5 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#C87D4B] focus:outline-none"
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
              className="w-full resize-none rounded-lg border border-[#C87D4B]/25 bg-[#050505] px-3.5 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#C87D4B] focus:outline-none"
            />
          </div>

          {profileError && (
            <p className="text-xs font-medium text-[#C24B3A]">{profileError}</p>
          )}

          <button
            type="submit"
            disabled={isSavingProfile}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#C87D4B] px-4 py-2.5 text-sm font-semibold text-[#050505] hover:bg-[#E6A972] transition-colors cursor-pointer disabled:opacity-50"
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
      </section>

      {/* Right: Save Current Mix & Manage Saved Playlists */}
      <section
        aria-label="Saved Party Playlists"
        className={`rounded-xl border bg-[#0B0A08] p-6 lg:col-span-7 space-y-6 shadow-[0_18px_45px_rgba(0,0,0,0.65)] ${
          sectionFocus === 'playlists'
            ? 'border-[#C87D4B]/55'
            : 'border-[#C87D4B]/22'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C87D4B]/16 pb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              Saved Party Playlists
            </h2>
            <p className="mt-0.5 text-xs text-[#B0947E]">
              Snapshot your current rotation with custom hook timestamps and reload anytime
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[#E6A972]">
            {currentRotationTracks.length} tracks in live rotation
          </span>
        </div>

        {/* Save Active Queue Form */}
        <form
          onSubmit={handleCreatePlaylist}
          className="rounded-xl border border-[#C87D4B]/20 bg-[#050505] p-4 space-y-3"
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
              className="rounded-lg border border-[#C87D4B]/25 bg-[#12100C] px-3 py-2 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#C87D4B] focus:outline-none"
            />
            <input
              type="text"
              maxLength={160}
              value={playlistDesc}
              onChange={(e) => setPlaylistDesc(e.target.value)}
              placeholder="Short note (optional)"
              className="rounded-lg border border-[#C87D4B]/25 bg-[#12100C] px-3 py-2 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#C87D4B] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#B0947E]">
              Captures all {currentRotationTracks.length} tracks with their exact hook windows.
            </p>
            <button
              type="submit"
              disabled={isSavingPlaylist || currentRotationTracks.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C87D4B] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#E6A972] transition-colors cursor-pointer disabled:opacity-40"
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
        <div className="divide-y divide-[rgba(200, 125, 75,0.1)]">
          {playlists.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[#FAF6EC]">
                No saved playlists yet
              </p>
              <p className="mt-1 text-xs text-[#B0947E]">
                Load a crate or add custom YouTube hooks, then save your setlist above for future parties.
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
                            className="rounded-md bg-[#C87D4B] px-2.5 py-1 text-xs font-semibold text-[#050505] cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#C87D4B] px-3 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#E6A972] transition-colors cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        <span>Play Set</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAppendPlaylistToQueue(playlist)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#C87D4B]/25 bg-[#12100C] px-2.5 py-1.5 text-xs text-[#FAF6EC] hover:border-[#C87D4B] transition-colors cursor-pointer"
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
                        className="rounded-md border border-[#C87D4B]/20 bg-[#050505] p-1.5 text-[#B0947E] hover:text-[#FAF6EC] cursor-pointer"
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
                        className="rounded-md border border-[#C87D4B]/20 bg-[#050505] p-1.5 text-[#B0947E] hover:text-[#C24B3A] cursor-pointer"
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
      </section>
    </div>
  );
};
