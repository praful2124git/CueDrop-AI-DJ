import React, { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  Loader2,
  LogIn,
  Play,
  Scissors,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CURATED_CRATES } from '../data/curatedCrates';
import type { TrackItem, UserCustomCrate } from '../types/dj';
import { extractYouTubeIdClient, formatSeconds } from '../utils/time';

interface AddHookModalProps {
  isOpen: boolean;
  customCrates: UserCustomCrate[];
  defaultAddedBy?: string;
  isAuthenticated?: boolean;
  onSignIn?: () => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
  onAddToQueue: (track: Partial<TrackItem>, playNext?: boolean) => void;
  onCreateCustomCrate: (
    crateName: string,
    coverImage: string,
    track: Partial<TrackItem>
  ) => Promise<UserCustomCrate | null>;
  onAddTrackToExistingCrate: (
    crateId: string,
    track: Partial<TrackItem>
  ) => Promise<UserCustomCrate | null>;
}

interface YouTubeSearchSuggestion {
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

function resizeCrateCoverFile(file: File): Promise<string> {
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

export const AddHookModal: React.FC<AddHookModalProps> = ({
  isOpen,
  customCrates,
  defaultAddedBy = 'Host',
  isAuthenticated = false,
  onSignIn,
  onClose,
  onAddToQueue,
  onCreateCustomCrate,
  onAddTrackToExistingCrate,
}) => {
  const [urlOrSearch, setUrlOrSearch] = useState('');
  const [suggestions, setSuggestions] = useState<YouTubeSearchSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [youtubeId, setYoutubeId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [durationSec, setDurationSec] = useState(220);
  const [hookStartSec, setHookStartSec] = useState(40);
  const [hookEndSec, setHookEndSec] = useState(84);
  const [hookSource, setHookSource] = useState<string>('');
  const [bpm, setBpm] = useState(124);
  const [previewTime, setPreviewTime] = useState(0);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Crate Creation / Target Selection
  const [crateMode, setCrateMode] = useState<'new' | 'existing'>('new');
  const [crateName, setCrateName] = useState('');
  const [crateCover, setCrateCover] = useState('/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png');
  const [hasCustomCover, setHasCustomCover] = useState(false);
  const [selectedCrateId, setSelectedCrateId] = useState('');

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewPlayerRef = useRef<{
    loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
    seekTo: (sec: number, allow: boolean) => void;
    playVideo: () => void;
    getCurrentTime: () => number;
    destroy: () => void;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      try {
        previewPlayerRef.current?.destroy();
      } catch {
        // Ignore
      }
      previewPlayerRef.current = null;
      return;
    }
    if (customCrates.length > 0 && !selectedCrateId) {
      setSelectedCrateId(customCrates[0].id);
    }
  }, [customCrates, isOpen, selectedCrateId]);

  useEffect(() => {
    if (!isOpen || !youtubeId) return;

    let intervalId: ReturnType<typeof setInterval> | null = null;

    const initPreview = () => {
      if (!window.YT?.Player) return;
      const el = document.getElementById('yt-hook-preview');
      if (!el) return;

      if (previewPlayerRef.current) {
        try {
          previewPlayerRef.current.loadVideoById({
            videoId: youtubeId,
            startSeconds: hookStartSec,
          });
        } catch {
          // Ignore
        }
      } else {
        previewPlayerRef.current = new window.YT.Player('yt-hook-preview', {
          height: '100%',
          width: '100%',
          videoId: youtubeId,
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
        });
      }

      intervalId = setInterval(() => {
        try {
          const t = previewPlayerRef.current?.getCurrentTime();
          if (typeof t === 'number' && Number.isFinite(t)) {
            setPreviewTime(Math.floor(t));
          }
        } catch {
          // Ignore
        }
      }, 400);
    };

    const timer = setTimeout(initPreview, 100);
    return () => {
      clearTimeout(timer);
      if (intervalId) clearInterval(intervalId);
    };
  }, [isOpen, youtubeId]);

  // Debounced YouTube song search when typing non-URL text
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = urlOrSearch.trim();
    const parsedId = extractYouTubeIdClient(trimmed);
    if (!trimmed || trimmed.length < 2 || parsedId) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/youtube-search?q=${encodeURIComponent(trimmed)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: YouTubeSearchSuggestion[] };
          setSuggestions(Array.isArray(data.results) ? data.results : []);
        } else {
          setSuggestions([]);
        }
      } catch {
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 380);

    return () => clearTimeout(timer);
  }, [isOpen, urlOrSearch]);

  if (!isOpen) return null;

  const applyMetaToState = (meta: YouTubeSearchSuggestion) => {
    setYoutubeId(meta.youtubeId);
    setTitle(meta.title);
    setArtist(meta.artist);
    setThumbnailUrl(meta.thumbnailUrl);
    setDurationSec(meta.durationSec || 220);
    setHookStartSec(meta.hookStartSec ?? 40);
    setHookEndSec(meta.hookEndSec ?? 84);
    setHookSource(meta.hookSource || 'Smart chorus structure model');
    setBpm(meta.bpm || 124);
    if (!hasCustomCover) {
      setCrateCover(meta.thumbnailUrl);
    }
    if (!crateName.trim()) {
      setCrateName(`${meta.artist} Mix`);
    }
  };

  const handleInputChange = async (rawValue: string) => {
    setUrlOrSearch(rawValue);
    setErrorMsg(null);
    const parsedId = extractYouTubeIdClient(rawValue);
    if (!parsedId) {
      return;
    }

    setSuggestions([]);
    setYoutubeId(parsedId);
    setIsLookingUp(true);
    try {
      const res = await fetch(
        `/api/youtube-meta?url=${encodeURIComponent(rawValue.trim())}`
      );
      if (res.ok) {
        const meta = (await res.json()) as YouTubeSearchSuggestion;
        applyMetaToState(meta);
      }
    } catch {
      const thumb = `https://i.ytimg.com/vi/${parsedId}/hqdefault.jpg`;
      applyMetaToState({
        youtubeId: parsedId,
        title: `Track (${parsedId})`,
        artist: 'Custom Drop',
        thumbnailUrl: thumb,
        durationSec: 220,
        hookStartSec: 40,
        hookEndSec: 84,
        hookSource: 'Smart chorus structure model',
        bpm: 124,
      });
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSelectSuggestion = async (item: YouTubeSearchSuggestion) => {
    setSuggestions([]);
    setUrlOrSearch(item.title);
    setErrorMsg(null);
    applyMetaToState(item);
    // Refine hook cue via watch page analysis
    setIsLookingUp(true);
    try {
      const res = await fetch(
        `/api/youtube-meta?url=${encodeURIComponent(item.youtubeId)}`
      );
      if (res.ok) {
        const analyzed = (await res.json()) as YouTubeSearchSuggestion;
        setHookStartSec(analyzed.hookStartSec);
        setHookEndSec(analyzed.hookEndSec);
        setDurationSec(analyzed.durationSec);
        setHookSource(analyzed.hookSource);
        setBpm(analyzed.bpm);
      }
    } catch {
      // Keep search estimate
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await resizeCrateCoverFile(file);
      setCrateCover(dataUrl);
      setHasCustomCover(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not process crate image.'
      );
    }
  };

  const handleTestHook = () => {
    if (!previewPlayerRef.current) return;
    try {
      previewPlayerRef.current.seekTo(hookStartSec, true);
      previewPlayerRef.current.playVideo();
    } catch {
      // Ignore
    }
  };

  const handleSubmit = async (mode: 'queue-only' | 'save-only' | 'save-and-queue') => {
    if (!youtubeId) {
      setErrorMsg('Search a song name or paste a valid YouTube link first.');
      return;
    }

    const safeStart = Math.max(0, Math.floor(hookStartSec));
    const safeEnd = Math.max(safeStart + 10, Math.floor(hookEndSec));

    const payload: Partial<TrackItem> = {
      youtubeId,
      title: title.trim() || `Custom Track (${youtubeId})`,
      artist: artist.trim() || 'Custom Drop',
      genre: 'custom',
      hookStartSec: safeStart,
      hookEndSec: safeEnd,
      durationSec: Math.max(safeEnd + 10, Math.floor(durationSec || 220)),
      bpm,
      thumbnailUrl: thumbnailUrl || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      addedBy: defaultAddedBy,
      isCustom: true,
    };

    if (mode === 'queue-only') {
      onAddToQueue(payload, false);
      onClose();
      return;
    }

    if (!isAuthenticated) {
      setErrorMsg('Sign in with Google to save custom crates to your cloud profile.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      let savedCrate: UserCustomCrate | null = null;
      if (crateMode === 'existing' && selectedCrateId) {
        savedCrate = await onAddTrackToExistingCrate(selectedCrateId, payload);
      } else {
        const cleanCrateName = crateName.trim();
        if (!cleanCrateName) {
          setErrorMsg('Enter a name for your new crate.');
          setIsSaving(false);
          return;
        }
        savedCrate = await onCreateCustomCrate(
          cleanCrateName,
          crateCover || payload.thumbnailUrl || '/assets/aistudio/golden-ai-dj-logo-gpt-image-2-6-sunburst-ai-playground-891761_b559f235.png',
          payload
        );
      }

      if (!savedCrate) {
        setErrorMsg('Could not save crate to your profile. Please try again.');
        return;
      }

      if (mode === 'save-and-queue') {
        onAddToQueue({ ...payload, genre: savedCrate.id }, false);
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Custom YouTube Hook & Create Crate"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-md"
    >
      <div className="liquid-glass-card w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-[#C87D4B]/38 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#C87D4B]/18 pb-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAF6EC]">
              Create Custom Crate &amp; Hook
            </h2>
            <p className="mt-1 text-xs text-[#B0947E]">
              Search any song or paste a YouTube link — CueDrop auto-detects the hook and saves your named crate to your profile.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="liquid-glass-btn rounded-xl border border-[#C87D4B]/28 p-2 text-[#B0947E] hover:text-[#FAF6EC] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {/* Song Search or YouTube URL Input */}
          <div>
            <label className="block text-xs font-medium text-[#B0947E] mb-1.5">
              Search Song Name or Paste YouTube URL
            </label>
            <div className="relative flex items-center">
              <Search className="absolute left-3 h-4 w-4 text-[#B0947E]" />
              <input
                type="text"
                value={urlOrSearch}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder="Search song title or paste https://youtube.com/watch?v=..."
                className="liquid-glass-subcard w-full rounded-xl border border-[#C87D4B]/28 pl-9 pr-9 py-2.5 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/55 focus:border-[#E6A972] focus:outline-none"
              />
              {(isSearching || isLookingUp) && (
                <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-[#E6A972]" />
              )}
            </div>

            {suggestions.length > 0 && (
              <div className="liquid-glass-subcard mt-2 max-h-56 overflow-y-auto divide-y divide-[rgba(200,125,75,0.12)] rounded-xl border border-[#C87D4B]/32">
                {suggestions.map((item) => (
                  <button
                    key={item.youtubeId}
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-9 w-12 rounded-lg object-cover border border-[#C87D4B]/22 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#FAF6EC] leading-snug break-words">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#B0947E] truncate">
                        {item.artist} · {formatSeconds(item.durationSec)} · Auto-hook{' '}
                        <span className="font-mono-tabular text-[#E6A972]">
                          {formatSeconds(item.hookStartSec)}–{formatSeconds(item.hookEndSec)}
                        </span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {errorMsg && (
              <p className="mt-1.5 text-xs text-[#C24B3A]">{errorMsg}</p>
            )}
          </div>

          {youtubeId && (
            <>
              <div className="overflow-hidden rounded-xl border border-[#C87D4B]/28 bg-black aspect-video">
                <div id="yt-hook-preview" className="h-full w-full" />
              </div>

              <div className="liquid-glass-subcard flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C87D4B]/24 p-3">
                <div className="space-y-0.5">
                  <div className="font-mono-tabular text-xs text-[#B0947E]">
                    Preview Position:{' '}
                    <span className="text-[#FAF6EC] font-semibold">
                      {formatSeconds(previewTime)}
                    </span>
                  </div>
                  {hookSource && (
                    <div className="flex items-center gap-1 text-[11px] text-[#E6A972]">
                      <Sparkles className="h-3 w-3" />
                      <span>Auto-Cue: {hookSource}</span>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextStart = previewTime;
                      setHookStartSec(nextStart);
                      if (hookEndSec <= nextStart + 10) {
                        setHookEndSec(nextStart + 44);
                      }
                    }}
                    className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/28 px-3 py-1.5 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
                  >
                    <Scissors className="h-3.5 w-3.5 text-[#E6A972]" />
                    <span>Set Start ({formatSeconds(previewTime)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHookEndSec(Math.max(hookStartSec + 10, previewTime))
                    }
                    className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/28 px-3 py-1.5 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
                  >
                    <span>Set End ({formatSeconds(previewTime)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTestHook}
                    className="liquid-glass-btn-primary inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Test Hook</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#B0947E] mb-1">
                    Track Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="liquid-glass-subcard w-full rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] focus:border-[#E6A972] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#B0947E] mb-1">
                    Artist
                  </label>
                  <input
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    className="liquid-glass-subcard w-full rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] focus:border-[#E6A972] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#B0947E] mb-1">
                    Hook Start (sec)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={hookStartSec}
                    onChange={(e) => setHookStartSec(Math.max(0, Number(e.target.value)))}
                    className="liquid-glass-subcard font-mono-tabular w-full rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] focus:border-[#E6A972] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#B0947E] mb-1">
                    Hook End (sec)
                  </label>
                  <input
                    type="number"
                    min={hookStartSec + 10}
                    value={hookEndSec}
                    onChange={(e) =>
                      setHookEndSec(Math.max(hookStartSec + 10, Number(e.target.value)))
                    }
                    className="liquid-glass-subcard font-mono-tabular w-full rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] focus:border-[#E6A972] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#B0947E] mb-1">
                    Tempo (BPM)
                  </label>
                  <input
                    type="number"
                    min={60}
                    max={200}
                    value={bpm}
                    onChange={(e) => setBpm(Number(e.target.value) || 120)}
                    className="liquid-glass-subcard font-mono-tabular w-full rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] focus:border-[#E6A972] focus:outline-none"
                  />
                </div>
              </div>

              {/* Crate Name & Cover Image Section */}
              <div className="liquid-glass-subcard rounded-xl border border-[#C87D4B]/28 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderPlus className="h-4 w-4 text-[#E6A972]" />
                    <span className="text-xs font-semibold text-[#FAF6EC]">
                      Save to Profile Crate
                    </span>
                    {!isAuthenticated && onSignIn && (
                      <button
                        type="button"
                        onClick={() => void onSignIn()}
                        className="liquid-glass-btn-primary inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold cursor-pointer"
                      >
                        <LogIn className="h-3 w-3" />
                        <span>Sign in with Google</span>
                      </button>
                    )}
                  </div>
                  {customCrates.length > 0 && (
                    <div className="liquid-glass-tabs flex items-center gap-1 rounded-xl border border-[#C87D4B]/24 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCrateMode('new')}
                        className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                          crateMode === 'new'
                            ? 'liquid-glass-tab-active font-semibold'
                            : 'text-[#B0947E]'
                        }`}
                      >
                        New Crate
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCrateMode('existing');
                          if (!selectedCrateId && customCrates[0]) {
                            setSelectedCrateId(customCrates[0].id);
                          }
                        }}
                        className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                          crateMode === 'existing'
                            ? 'liquid-glass-tab-active font-semibold'
                            : 'text-[#B0947E]'
                        }`}
                      >
                        Existing Crate ({customCrates.length})
                      </button>
                    </div>
                  )}
                </div>

                {crateMode === 'new' || customCrates.length === 0 ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    {/* Crate Cover Preview + Upload */}
                    <div className="flex items-center gap-3 sm:flex-col sm:items-center shrink-0">
                      <img
                        src={crateCover}
                        alt="New crate cover"
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 rounded-xl object-cover border border-[#C87D4B]/45 bg-[#12100C]"
                      />
                      <button
                        type="button"
                        onClick={() => coverFileInputRef.current?.click()}
                        className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#C87D4B]/35 px-2.5 py-1 text-[11px] font-medium text-[#FAF6EC] hover:border-[#E6A972] cursor-pointer"
                      >
                        <Upload className="h-3 w-3 text-[#E6A972]" />
                        <span>Upload Art</span>
                      </button>
                      <input
                        ref={coverFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleCoverUpload}
                        className="hidden"
                      />
                    </div>

                    <div className="flex-1 space-y-2.5">
                      <div>
                        <label className="block text-xs font-medium text-[#B0947E] mb-1">
                          New Crate Name
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={crateName}
                          onChange={(e) => setCrateName(e.target.value)}
                          placeholder="e.g. Midnight House Drops"
                          className="liquid-glass-subcard w-full rounded-xl border border-[#C87D4B]/28 px-3 py-2 text-sm text-[#FAF6EC] placeholder:text-[#B0947E]/50 focus:border-[#E6A972] focus:outline-none"
                        />
                      </div>

                      <div>
                        <span className="block text-[11px] text-[#B0947E] mb-1.5">
                          Or pick quick crate artwork:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {thumbnailUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setCrateCover(thumbnailUrl);
                                setHasCustomCover(true);
                              }}
                              title="Use song thumbnail"
                              className={`h-8 w-8 overflow-hidden rounded border cursor-pointer ${
                                crateCover === thumbnailUrl
                                  ? 'border-2 border-[#C87D4B]'
                                  : 'border-[#C87D4B]/25 opacity-75 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={thumbnailUrl}
                                alt="Song thumbnail"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            </button>
                          )}
                          {CURATED_CRATES.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setCrateCover(preset.coverImage);
                                setHasCustomCover(true);
                              }}
                              title={preset.name}
                              className={`h-8 w-8 overflow-hidden rounded border cursor-pointer ${
                                crateCover === preset.coverImage
                                  ? 'border-2 border-[#C87D4B]'
                                  : 'border-[#C87D4B]/25 opacity-75 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={preset.coverImage}
                                alt={preset.name}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#B0947E] mb-1.5">
                      Choose Saved Profile Crate
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {customCrates.map((crate) => (
                        <button
                          key={crate.id}
                          type="button"
                          onClick={() => setSelectedCrateId(crate.id)}
                          className={`flex items-center gap-2.5 rounded-xl border p-2 text-left cursor-pointer ${
                            selectedCrateId === crate.id
                              ? 'liquid-glass-btn border-[#E6A972]/75'
                              : 'liquid-glass-subcard border-[#C87D4B]/22 hover:border-[#C87D4B]/55'
                          }`}
                        >
                          <img
                            src={crate.coverImage}
                            alt={crate.name}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-lg object-cover border border-[#C87D4B]/25 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#FAF6EC] truncate">
                              {crate.name}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-[#B0947E]">
                              {crate.tracks.length} hooks
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#C87D4B]/18 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="liquid-glass-btn rounded-xl border border-[#C87D4B]/28 px-4 py-2 text-xs font-medium text-[#B0947E] hover:text-[#FAF6EC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!youtubeId || isSaving}
            onClick={() => handleSubmit('queue-only')}
            className="liquid-glass-btn rounded-xl border border-[#C87D4B]/45 px-3.5 py-2 text-xs font-medium text-[#FAF6EC] hover:border-[#E6A972] disabled:opacity-40 cursor-pointer"
          >
            Queue Only
          </button>
          <button
            type="button"
            disabled={!youtubeId || isSaving}
            onClick={() => handleSubmit('save-only')}
            className="liquid-glass-btn rounded-xl border border-[#E6A972]/60 px-3.5 py-2 text-xs font-semibold text-[#E6A972] hover:border-[#E6A972] disabled:opacity-40 cursor-pointer"
          >
            Save to Crate
          </button>
          <button
            type="button"
            disabled={!youtubeId || isSaving}
            onClick={() => handleSubmit('save-and-queue')}
            className="liquid-glass-btn-primary rounded-xl border px-4 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            {isSaving ? 'Saving...' : 'Save Crate & Queue'}
          </button>
        </div>
      </div>
    </div>
  );
};
