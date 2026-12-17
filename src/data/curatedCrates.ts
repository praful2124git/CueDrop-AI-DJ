import type { CrateDefinition, GenreId, TrackItem } from '../types/dj';

export function ytThumb(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
}

function makeCuratedTrack(
  id: string,
  youtubeId: string,
  title: string,
  artist: string,
  genre: Exclude<GenreId, 'custom'>,
  hookStartSec: number,
  hookEndSec: number,
  durationSec: number,
  bpm: number
): TrackItem {
  return {
    id,
    youtubeId,
    title,
    artist,
    genre,
    hookStartSec,
    hookEndSec,
    durationSec,
    bpm,
    thumbnailUrl: ytThumb(youtubeId),
    addedBy: 'Curated Crate',
    addedAt: 0,
    votes: 0,
    voterIds: [],
  };
}

export const CURATED_CRATES: CrateDefinition[] = [
  {
    id: 'bollywood-punjabi',
    name: 'Bollywood & Punjabi Party',
    subtitle: 'Dhol drops, wedding floor-fillers & Punjabi club anthems',
    eraNote: '108 – 132 BPM · Peak Hook Cuts',
    coverImage: '/src/assets/images/crate_bollywood_vinyl_1797463089691.jpg',
    tracks: [
      makeCuratedTrack(
        'bp-1',
        'k4yXQkG2s1E',
        'Kala Chashma',
        'Amar Arshi, Badshah & Neha Kakkar',
        'bollywood-punjabi',
        46,
        92,
        186,
        125
      ),
      makeCuratedTrack(
        'bp-2',
        'A1VTaAYH3Hc',
        'Badtameez Dil',
        'Benny Dayal & Shefali Alvares',
        'bollywood-punjabi',
        54,
        102,
        245,
        130
      ),
      makeCuratedTrack(
        'bp-3',
        'VNs_cCtdbPc',
        'Brown Munde',
        'AP Dhillon, Gurinder Gill & Shinda Kahlon',
        'bollywood-punjabi',
        38,
        84,
        255,
        108
      ),
      makeCuratedTrack(
        'bp-4',
        'udra3Mfw2oo',
        'London Thumakda',
        'Labh Janjua, Sonu Kakkar & Neha Kakkar',
        'bollywood-punjabi',
        42,
        88,
        230,
        128
      ),
      makeCuratedTrack(
        'bp-5',
        'GJMB6ihX_bs',
        'Mundian To Bach Ke',
        'Panjabi MC',
        'bollywood-punjabi',
        26,
        72,
        238,
        101
      ),
      makeCuratedTrack(
        'bp-6',
        'vTIIMJ9IBhw',
        'Tunak Tunak Tun',
        'Daler Mehndi',
        'bollywood-punjabi',
        34,
        80,
        256,
        134
      ),
    ],
  },
  {
    id: 'hiphop-rnb',
    name: 'Hip-Hop & R&B Club',
    subtitle: 'Heavy 808s, horn stabs & midnight bounce classics',
    eraNote: '95 – 155 BPM · Drop-First Cuts',
    coverImage: '/src/assets/images/crate_hiphop_vinyl_1797463090648.jpg',
    tracks: [
      makeCuratedTrack(
        'hh-1',
        'GxBSyjqQ48I',
        'Yeah!',
        'Usher ft. Lil Jon & Ludacris',
        'hiphop-rnb',
        44,
        92,
        252,
        105
      ),
      makeCuratedTrack(
        'hh-2',
        'tvTRZJ-4EyI',
        'HUMBLE.',
        'Kendrick Lamar',
        'hiphop-rnb',
        36,
        82,
        183,
        150
      ),
      makeCuratedTrack(
        'hh-3',
        'ViwtNLUqkMY',
        'Crazy In Love',
        'Beyonce ft. Jay-Z',
        'hiphop-rnb',
        32,
        80,
        236,
        99
      ),
      makeCuratedTrack(
        'hh-4',
        '6EEWhaQ_jEo',
        'SICKO MODE',
        'Travis Scott ft. Drake',
        'hiphop-rnb',
        66,
        118,
        322,
        155
      ),
    ],
  },
  {
    id: 'edm-house',
    name: 'EDM, House & Dance',
    subtitle: 'Big-room builds, French filter house & festival euphoric hooks',
    eraNote: '123 – 128 BPM · Drop-to-Drop',
    coverImage: '/src/assets/images/crate_edm_vinyl_1797463104080.jpg',
    tracks: [
      makeCuratedTrack(
        'ed-1',
        '_ovdmxHzvbc',
        'Levels',
        'Avicii',
        'edm-house',
        56,
        106,
        199,
        126
      ),
      makeCuratedTrack(
        'ed-2',
        'JRJuLPNroDw',
        'Titanium',
        'David Guetta ft. Sia',
        'edm-house',
        64,
        114,
        245,
        126
      ),
      makeCuratedTrack(
        'ed-3',
        'FGBhQbmPwH8',
        'One More Time',
        'Daft Punk',
        'edm-house',
        48,
        98,
        320,
        123
      ),
      makeCuratedTrack(
        'ed-4',
        'IcrbM1l_BoI',
        'Wake Me Up',
        'Avicii',
        'edm-house',
        62,
        110,
        272,
        124
      ),
      makeCuratedTrack(
        'ed-5',
        '1y6smkh6c-0',
        "Don't You Worry Child",
        'Swedish House Mafia ft. John Martin',
        'edm-house',
        78,
        128,
        332,
        129
      ),
    ],
  },
  {
    id: 'pop-throwbacks',
    name: 'Pop Throwbacks & Singalongs',
    subtitle: 'Brass funk, 80s synth euphoria & hands-in-the-air choruses',
    eraNote: '100 – 148 BPM · Chorus Locks',
    coverImage: '/src/assets/images/crate_pop_vinyl_1797463101455.jpg',
    tracks: [
      makeCuratedTrack(
        'pt-1',
        'OPf0YbXqDm0',
        'Uptown Funk',
        'Mark Ronson ft. Bruno Mars',
        'pop-throwbacks',
        52,
        102,
        270,
        115
      ),
      makeCuratedTrack(
        'pt-2',
        'gGdGFtwCNBE',
        'Mr. Brightside',
        'The Killers',
        'pop-throwbacks',
        42,
        92,
        227,
        148
      ),
      makeCuratedTrack(
        'pt-3',
        'xFrGuyu1AE8',
        'Dancing Queen',
        'ABBA',
        'pop-throwbacks',
        36,
        86,
        232,
        101
      ),
      makeCuratedTrack(
        'pt-4',
        'eH3giaIzlgc',
        'I Wanna Dance with Somebody',
        'Whitney Houston',
        'pop-throwbacks',
        48,
        96,
        315,
        119
      ),
    ],
  },
];

export function getAllCuratedTracks(): TrackItem[] {
  return CURATED_CRATES.flatMap((c) => c.tracks);
}

export function getCrateCoverByGenre(genre: GenreId): string {
  const match = CURATED_CRATES.find((c) => c.id === genre);
  return match?.coverImage ?? CURATED_CRATES[0].coverImage;
}
