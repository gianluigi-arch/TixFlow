import type { EventItem, TicketTier } from '@/types/api';

export const EVENT_COVER_FALLBACK_SRC = '/images/concerts/bts-cover.jpg';

export type ConcertScope = 'WORLD_TOUR' | 'FESTIVAL' | 'LOCAL';

export const CONCERT_SCOPES = [
  { id: 'ALL', label: 'ALL' },
  { id: 'WORLD_TOUR', label: 'WORLD TOUR' },
  { id: 'FESTIVAL', label: 'FESTIVAL' },
  { id: 'LOCAL', label: 'TIKET LOKAL' },
] as const;

export type ConcertScopeFilter = (typeof CONCERT_SCOPES)[number]['id'];

export const INDONESIAN_PROVINCES = [
  'DKI Jakarta',
  'Banten',
  'Jawa Barat',
  'Jawa Tengah',
  'DI Yogyakarta',
  'Jawa Timur',
  'Bali',
  'Sumatera Utara',
  'Sumatera Barat',
  'Sumatera Selatan',
  'Riau',
  'Lampung',
  'Kalimantan Timur',
  'Kalimantan Selatan',
  'Sulawesi Selatan',
  'Sulawesi Utara',
  'Nusa Tenggara Barat',
  'Papua',
] as const;

export interface DocumentationPhoto {
  id: string;
  src: string;
  title: string;
  caption: string;
  alt: string;
  credit: string;
}

export interface GuestStarItem {
  name: string;
  photoSrc: string;
  isHeadliner?: boolean;
}

export interface EventVisuals {
  theme: string;
  scope: ConcertScope;
  scopeLabel: 'WORLD TOUR' | 'FESTIVAL' | 'TIKET LOKAL';
  artist: string;
  aliases: string[];
  lineup?: GuestStarItem[];
  genre: string;
  categoryLabel: string;
  tag: string;
  coverSrc: string;
  gallery: DocumentationPhoto[];
  getTierPerks: (tier: TicketTier) => string[];
}

const GUEST_STAR_PHOTOS: Record<string, string> = {
  // Existing verified local concert photos
  Tulus: '/images/concerts/local-tulus.jpg',
  'Padi Reborn': '/images/concerts/local-padi.jpg',
  'Iwan Fals': '/images/concerts/local-iwanfals.jpg',
  'Denny Caknan': '/images/concerts/local-denny.jpg',
  'Sheila on 7': '/images/concerts/local-sheilaon7.jpg',
  'Dewa 19': '/images/concerts/local-dewa19.jpg',
  Noah: '/images/concerts/local-noah.jpg',
  Slank: '/images/concerts/local-slank.jpg',
  Raisa: '/images/concerts/local-raisa.jpg',
  Afgan: '/images/concerts/local-afgan.jpg',
  JKT48: '/images/concerts/local-jkt48.jpg',
  Kahitna: '/images/concerts/local-kahitna.jpg',
  Gigi: '/images/concerts/local-gigi.jpg',
  // Verified Wikimedia Commons artist photos
  Hindia: '/images/artists/hindia.jpg',
  'Nadin Amizah': '/images/artists/nadin-amizah.jpg',
  "Maliq & D'Essentials": '/images/artists/maliq-d-essentials.jpg',
  Vierratale: '/images/artists/vierratale.jpg',
  'Sal Priadi': '/images/artists/sal-priadi.png',
  'Reality Club': '/images/artists/reality-club.jpg',
  'Efek Rumah Kaca': '/images/artists/efek-rumah-kaca.jpg',
  Barasuara: '/images/artists/barasuara.jpg',
  Seringai: '/images/artists/seringai.jpg',
  'White Shoes & The Couples Company': '/images/artists/white-shoes-and-the-couples-company.jpg',
  'Kunto Aji': '/images/artists/kunto-aji.png',
  NIKI: '/images/artists/niki.jpg',
  'Rich Brian': '/images/artists/rich-brian.png',
  LANY: '/images/artists/lany.jpg',
  HONNE: '/images/artists/honne.jpg',
  'Isyana Sarasvati': '/images/artists/isyana-sarasvati.jpg',
  'Dipha Barus': '/images/artists/dipha-barus.jpg',
  Mocca: '/images/artists/mocca.jpg',
  Burgerkill: '/images/artists/burgerkill.jpg',
  'Yura Yunita': '/images/artists/yura-yunita.png',
  'Ardhito Pramono': '/images/artists/ardhito-pramono.jpg',
  RAN: '/images/artists/ran.jpg',
  'Indra Lesmana': '/images/artists/indra-lesmana.jpg',
  'Fiersa Besari': '/images/artists/fiersa-besari.png',
  'Superman Is Dead': '/images/artists/superman-is-dead.png',
  'Agnez Mo': '/images/artists/agnez-mo.jpg',
  Rossa: '/images/artists/rossa.jpg',
  'Maudy Ayunda': '/images/artists/maudy-ayunda.jpg',
  Andien: '/images/artists/andien.jpg',
  Tompi: '/images/artists/tompi.jpg',
  Judika: '/images/artists/judika.jpg',
  'Rizky Febian': '/images/artists/rizky-febian.png',
  Mahalini: '/images/artists/mahalini.png',
  'Tiara Andini': '/images/artists/tiara-andini.jpg',
  Lyodra: '/images/artists/lyodra.jpg',
  'Marion Jola': '/images/artists/marion-jola.png',
};

function buildLineup(names: string[], headlinerCount = 3): GuestStarItem[] {
  return names.map((name, idx) => ({
    name,
    photoSrc: GUEST_STAR_PHOTOS[name] ?? '/images/concerts/local-crowd-1.jpg',
    isHeadliner: idx < headlinerCount,
  }));
}

const PROVINCE_MATCHERS: Array<{ province: string; keywords: string[] }> = [
  { province: 'DKI Jakarta', keywords: ['dki jakarta', 'jakarta', 'gbk', 'gelora bung karno', 'jis', 'senayan', 'ancol', 'kemayoran'] },
  { province: 'Banten', keywords: ['banten', 'ice bsd', 'bsd', 'tangerang', 'serang', 'cilegon'] },
  { province: 'Jawa Barat', keywords: ['jawa barat', 'bandung', 'bekasi', 'bogor', 'depok', 'cirebon', 'eldorado'] },
  { province: 'Jawa Tengah', keywords: ['jawa tengah', 'semarang', 'solo', 'surakarta', 'prpp', 'purwokerto', 'magelang'] },
  { province: 'DI Yogyakarta', keywords: ['di yogyakarta', 'yogyakarta', 'jogja', 'jogjakarta', 'kridosono', 'prambanan', 'sleman'] },
  { province: 'Jawa Timur', keywords: ['jawa timur', 'surabaya', 'malang', 'sidoarjo', 'jatim'] },
  { province: 'Kalimantan Timur', keywords: ['kalimantan timur', 'balikpapan', 'samarinda', 'kaltim'] },
  { province: 'Kalimantan Selatan', keywords: ['kalimantan selatan', 'banjarmasin', 'kalsel'] },
  { province: 'Bali', keywords: ['bali', 'badung', 'denpasar', 'gwk', 'ubud', 'kuta'] },
  { province: 'Sumatera Utara', keywords: ['sumatera utara', 'medan', 'sumut'] },
  { province: 'Sumatera Barat', keywords: ['sumatera barat', 'padang', 'sumbar'] },
  { province: 'Sumatera Selatan', keywords: ['sumatera selatan', 'palembang', 'sumsel'] },
  { province: 'Riau', keywords: ['riau', 'pekanbaru'] },
  { province: 'Lampung', keywords: ['lampung', 'bandar lampung'] },
  { province: 'Sulawesi Selatan', keywords: ['sulawesi selatan', 'makassar', 'karebosi', 'sulsel'] },
  { province: 'Sulawesi Utara', keywords: ['sulawesi utara', 'manado', 'sulut'] },
  { province: 'Nusa Tenggara Barat', keywords: ['nusa tenggara barat', 'lombok', 'mataram', 'ntb'] },
  { province: 'Papua', keywords: ['papua', 'jayapura'] },
];

export function extractProvince(location: string): string {
  const lower = location.toLowerCase();
  for (const item of PROVINCE_MATCHERS) {
    if (
      item.keywords.some((kw) =>
        kw === 'bali' ? /\bbali\b/.test(lower) : lower.includes(kw),
      )
    ) {
      return item.province;
    }
  }
  return 'Lainnya';
}

const BTS_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'bts-1',
    src: '/images/concerts/bts-doc-1.jpg',
    title: 'Mic Drop Live — Hong Kong',
    caption: 'Aksi panggung BTS membawakan "Mic Drop" saat rangkaian Love Yourself World Tour.',
    alt: 'BTS tampil membawakan Mic Drop di panggung Love Yourself Tour Hong Kong',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'bts-2',
    src: '/images/concerts/bts-doc-2.jpg',
    title: 'Full Stage Choreography',
    caption: 'Formasi panggung dan sorotan lampu LED stadium dalam konser Love Yourself Tour.',
    alt: 'Formasi panggung BTS saat konser Love Yourself di Hong Kong',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'bts-3',
    src: '/images/concerts/bts-doc-3.jpg',
    title: 'Lautan ARMY — Hamilton',
    caption: 'Atmosfer ribuan penggemar ARMY memenuhi arena selama tur dunia BTS.',
    alt: 'Kerumunan penggemar ARMY saat konser BTS di Hamilton, Canada',
    credit: 'Wikimedia Commons',
  },
];

const MCR_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'mcr-1',
    src: '/images/concerts/mcr-doc-1.jpg',
    title: 'Pyrotechnics Live Stage',
    caption: 'Panggung dramatis My Chemical Romance dengan efek api langsung selama tur dunia.',
    alt: 'Penampilan My Chemical Romance dengan efek api panggung',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'mcr-2',
    src: '/images/concerts/mcr-doc-2.jpg',
    title: 'Live in the Rain — Black Parade',
    caption: 'Momen ikonik MCR tampil di bawah guyuran hujan saat membawakan era The Black Parade.',
    alt: 'My Chemical Romance tampil saat hujan di festival musik',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'mcr-3',
    src: '/images/concerts/mcr-doc-3.jpg',
    title: 'Arena Show — Newcastle',
    caption: 'Dokumentasi konser arena My Chemical Romance dengan dukungan penuh penonton.',
    alt: 'Konser My Chemical Romance di arena indoor Newcastle',
    credit: 'Wikimedia Commons',
  },
];

const A7X_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'a7x-1',
    src: '/images/concerts/a7x-doc-1.jpg',
    title: 'Rock im Park Main Stage',
    caption: 'Avenged Sevenfold menggeber panggung utama festival Rock im Park di Jerman.',
    alt: 'Avenged Sevenfold tampil di panggung utama Rock im Park 2018',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'a7x-2',
    src: '/images/concerts/a7x-doc-2.jpg',
    title: 'Guitar Solo Spotlight',
    caption: 'Aksi gitar intens dengan tata cahaya panggung metal berskala festival dunia.',
    alt: 'Gitaris Avenged Sevenfold saat konser Rock im Park',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'a7x-3',
    src: '/images/concerts/a7x-doc-3.jpg',
    title: 'Live Production Nürnberg',
    caption: 'Tata panggung dan pencahayaan penuh energi di konser Avenged Sevenfold.',
    alt: 'Panggung konser Avenged Sevenfold di Nürnberg',
    credit: 'Wikimedia Commons',
  },
];

const OASIS_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'oasis-1',
    src: '/images/concerts/oasis-doc-1.jpg',
    title: 'Noel Gallagher — Wembley Stadium Guitar Set',
    caption: "Noel Gallagher memainkan gitar elektrik merah di atas panggung selama konser Oasis Live '25 di Wembley Stadium, London (28 September 2025).",
    alt: "Noel Gallagher bermain gitar saat konser Oasis Live '25 di Wembley Stadium",
    credit: 'Wikimedia Commons',
  },
  {
    id: 'oasis-2',
    src: '/images/concerts/oasis-doc-2.jpg',
    title: 'Liam Gallagher — Commanding Wembley Stage',
    caption: "Liam Gallagher mengangkat tangan menyapa penonton di depan layar visual merah muda dan ungu selama konser Oasis Live '25 di Wembley Stadium, London (28 September 2025).",
    alt: "Liam Gallagher menyapa penonton di Wembley Stadium saat tur Oasis Live '25",
    credit: 'Wikimedia Commons',
  },
  {
    id: 'oasis-3',
    src: '/images/concerts/oasis-doc-3.jpg',
    title: "Oasis Live '25 — Rogers Stadium Toronto Crowd",
    caption: "Pemandangan panorama malam hari lautan penonton dan lampu panggung stadion saat konser Oasis Live '25 di Rogers Stadium, Toronto (24 Agustus 2025).",
    alt: "Lautan penonton konser Oasis Live '25 di Rogers Stadium Toronto",
    credit: 'Wikimedia Commons',
  },
];

const COLDPLAY_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'coldplay-1',
    src: '/images/concerts/coldplay-doc-1.jpg',
    title: 'Live in Philippines — Green Stage Light',
    caption: 'Penampilan panggung utama Coldplay dengan sorot lampu hijau dan layar raksasa menampilkan Chris Martin di Filipina (20 Januari 2024).',
    alt: 'Penampilan panggung utama Coldplay dengan lampu hijau di Filipina',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'coldplay-2',
    src: '/images/concerts/coldplay-doc-2.jpg',
    title: 'Cosmic Visuals — Planetary Stage Backdrop',
    caption: 'Visual planet bercahaya oranye di atas panggung saat Chris Martin tampil live dalam rangkaian konser Coldplay di Filipina (20 Januari 2024).',
    alt: 'Visual planet oranye di panggung konser Coldplay',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'coldplay-3',
    src: '/images/concerts/coldplay-doc-3.jpg',
    title: 'Star Confetti Finale — Crowd Celebration',
    caption: 'Hujan konfeti bintang dan lampu arena biru-ungu di tengah lautan penonton saat konser Coldplay di Filipina (20 Januari 2024).',
    alt: 'Hujan konfeti bintang di tengah penonton konser Coldplay',
    credit: 'Wikimedia Commons',
  },
];

const LINKINPARK_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'lp-1',
    src: '/images/concerts/linkinpark-doc-1.jpg',
    title: 'Ocean of Lights — The O2 Arena Crowd',
    caption: 'Suasana arena biru dramatis dipenuhi cahaya ponsel penonton selama pertunjukan Linkin Park di The O2 Arena, London (24 September 2024).',
    alt: 'Lautan cahaya ponsel penonton konser Linkin Park di London',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'lp-2',
    src: '/images/concerts/linkinpark-doc-2.jpg',
    title: 'Laser Stage — London 2024',
    caption: 'Formasi panggung Linkin Park diterangi sorot lampu hijau di The O2 Arena, London (24 September 2024).',
    alt: 'Formasi panggung Linkin Park bermandikan lampu hijau di London',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'lp-3',
    src: '/images/concerts/linkinpark-doc-3.jpg',
    title: 'Drum Platform — Encore Energy',
    caption: 'Drummer Linkin Park mengangkat tangan di atas panggung dengan latar pencahayaan cyan dan layar stadion di The O2 Arena, London (24 September 2024).',
    alt: 'Drummer Linkin Park di panggung The O2 Arena London',
    credit: 'Wikimedia Commons',
  },
];

const BLACKPINK_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'bp-1',
    src: '/images/concerts/blackpink-doc-1.jpg',
    title: 'Born Pink World Tour — London Stage',
    caption: 'Keempat member BLACKPINK tampil penuh energi di atas panggung saat konser Born Pink World Tour di London (1 Desember 2022).',
    alt: 'Keempat member BLACKPINK di panggung Born Pink World Tour London',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'bp-2',
    src: '/images/concerts/blackpink-doc-2.jpg',
    title: 'Born Pink World Tour — Hanoi Spotlight',
    caption: 'Aksi panggung kompak keempat member BLACKPINK di bawah sorotan lampu biru saat konser Born Pink World Tour di Hanoi (2023).',
    alt: 'BLACKPINK tampil kompak di Born Pink World Tour Hanoi',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'bp-3',
    src: '/images/concerts/blackpink-doc-3.jpg',
    title: 'In Your Area Tour — Amsterdam Arena',
    caption: 'Pemandangan luas panggung arena bernuansa merah muda dan ungu dengan kerumunan penonton saat konser BLACKPINK di Amsterdam (18 Mei 2019).',
    alt: 'Arena konser BLACKPINK di Amsterdam',
    credit: 'Wikimedia Commons',
  },
];

const GREENDAY_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'gd-1',
    src: '/images/concerts/greenday-doc-1.jpg',
    title: 'Wuhlheide Amphitheater — Berlin Crowd',
    caption: 'Ribuan penonton memadati amfiteater terbuka dengan panggung menyala merah saat konser Green Day di Parkbühne Wuhlheide, Berlin (1 Juni 2022).',
    alt: 'Kerumunan konser Green Day di Berlin',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'gd-2',
    src: '/images/concerts/greenday-doc-2.jpg',
    title: 'Pyrotechnic Finale — Denver 2021',
    caption: 'Semburan api piroteknik di atas panggung stadion dengan tangan penonton terangkat saat konser Green Day Hella Mega Tour di Denver (2021).',
    alt: 'Piroteknik panggung konser Green Day di Denver',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'gd-3',
    src: '/images/concerts/greenday-doc-3.jpg',
    title: 'Rock im Park — Mike Dirnt on Bass',
    caption: 'Aksi panggung close-up bassist Mike Dirnt memainkan bass elektrik saat konser Green Day di Rock im Park (2013).',
    alt: 'Mike Dirnt bermain bass pada konser Green Day di Rock im Park',
    credit: 'Wikimedia Commons',
  },
];

const BRUNOMARS_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'bm-1',
    src: '/images/concerts/brunomars-doc-1.jpg',
    title: 'The Hooligans Live — Brass & Groove',
    caption: 'Bruno Mars bersama jajaran band dan tiup The Hooligans beraksi energik di bawah cahaya panggung merah muda keemasan di Singapura.',
    alt: 'Bruno Mars dan The Hooligans tampil live di Singapura',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'bm-2',
    src: '/images/concerts/brunomars-doc-2.jpg',
    title: 'Electric Blue Encore — Singapore',
    caption: 'Bruno Mars dan band tampil kompak bermandikan lampu biru elektrik saat konser live di Singapura.',
    alt: 'Konser Bruno Mars di bawah cahaya biru di Singapura',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'bm-3',
    src: '/images/concerts/brunomars-doc-3.jpg',
    title: 'Live on Keys — Houston Concert',
    caption: 'Bruno Mars tampil memainkan keyboard Nord merah di atas panggung dengan latar biru saat konser di Houston.',
    alt: 'Bruno Mars memainkan keyboard pada konser di Houston',
    credit: 'Wikimedia Commons',
  },
];

const JOHNMAYER_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'jm-1',
    src: '/images/concerts/johnmayer-doc-1.jpg',
    title: 'Live at Madison Square Garden — 2019',
    caption: 'John Mayer memainkan gitar elektrik di panggung dengan sorotan lampu biru-ungu saat konser di Madison Square Garden, New York (Juli 2019).',
    alt: 'John Mayer bermain gitar di Madison Square Garden 2019',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'jm-2',
    src: '/images/concerts/johnmayer-doc-2.jpg',
    title: 'Guitar Solo Spotlight — 2019 Tour',
    caption: 'John Mayer beraksi dengan gitar elektriknya di bawah sorotan lampu panggung putih terang saat tur tahun 2019.',
    alt: 'John Mayer melakukan solo gitar pada tur 2019',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'jm-3',
    src: '/images/concerts/johnmayer-doc-3.jpg',
    title: 'Intimate Live Set — Guitar Session',
    caption: 'John Mayer tampil live bernyanyi dan bermain gitar di depan latar LED merah bersama penonton yang merekam penampilannya (2008).',
    alt: 'Sesi gitar intim John Mayer dengan latar LED merah',
    credit: 'Wikimedia Commons',
  },
];

const LOCAL_SHARED_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'local-1',
    src: '/images/concerts/local-crowd-1.jpg',
    title: 'Euforia Penonton Lokal',
    caption: 'Antusiasme ribuan penonton konser terbuka di alun-alun kota di Indonesia.',
    alt: 'Kerumunan penonton konser musik malam hari di Indonesia',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'local-2',
    src: '/images/concerts/local-crowd-2.jpg',
    title: 'Festival Musik Tanah Air',
    caption: 'Suasana panggung festival musik independen lokal penuh energi.',
    alt: 'Penampilan band pada festival musik lokal Indonesia',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'local-3',
    src: '/images/concerts/local-stage-3.jpg',
    title: 'Sorotan Panggung Utama',
    caption: 'Tata cahaya dramatis dan atmosfer hangat pertunjukan musik live lokal.',
    alt: 'Panggung musik live dengan tata cahaya panggung di Indonesia',
    credit: 'Wikimedia Commons',
  },
];

const FESTIVAL_SHARED_PHOTOS: DocumentationPhoto[] = [
  {
    id: 'fest-1',
    src: '/images/concerts/fest-doc-1.jpg',
    title: 'Festival Atmosphere — Mainstage Panorama',
    caption: 'Lautan penonton memenuhi area lapangan rumput menghadap panggung utama megah di festival musik outdoor (2019).',
    alt: 'Panorama panggung utama dan lautan penonton festival musik outdoor',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'fest-2',
    src: '/images/concerts/fest-doc-2.jpg',
    title: 'Pyramid Stage — Blue Hour Festival Glow',
    caption: 'Panggung ikonik berbentuk piramida menyala hangat di bawah langit senja biru tua selama festival musik outdoor (Glastonbury 2016).',
    alt: 'Panggung piramida festival musik outdoor saat senja',
    credit: 'Wikimedia Commons',
  },
  {
    id: 'fest-3',
    src: '/images/concerts/fest-doc-3.jpg',
    title: 'Golden Crowd Hands — Live Festival Moment',
    caption: 'Tangan para penonton terangkat serentak diterangi cahaya keemasan panggung saat momen puncak penampilan live di Coachella (2010).',
    alt: 'Tangan penonton terangkat diterangi cahaya keemasan di festival musik',
    credit: 'Wikimedia Commons',
  },
];

function classifyTierLevel(
  scope: ConcertScope,
  tier: TicketTier,
): 'vip' | 'mid' | 'entry' {
  const lower = tier.name.toLowerCase();
  if (
    lower.includes('vip') ||
    lower.includes('vib') ||
    lower.includes('soundcheck') ||
    lower.includes('backstage') ||
    lower.includes('anthology') ||
    lower.includes('deathbat') ||
    lower.includes('diamond') ||
    lower.includes('lounge') ||
    lower.includes('front row') ||
    lower.includes('hi-touch') ||
    tier.price >= (scope === 'WORLD_TOUR' ? 3000000 : scope === 'FESTIVAL' ? 900000 : 550000)
  ) {
    return 'vip';
  }

  if (
    scope === 'WORLD_TOUR' &&
    (lower.includes('cat 2') ||
      lower.includes('cat 3') ||
      lower.includes('tribun atas') ||
      lower.includes('upper') ||
      lower.includes('silver'))
  ) {
    return 'entry';
  }

  if (
    lower.includes('gold') ||
    lower.includes('tribun') ||
    lower.includes('tribune') ||
    lower.includes('front') ||
    lower.includes('pit') ||
    lower.includes('special') ||
    lower.includes('cat 1') ||
    lower.includes('3-day') ||
    lower.includes('2-day') ||
    lower.includes('weekend') ||
    lower.includes('fest ga') ||
    lower.includes('regular all-stage') ||
    tier.price >= (scope === 'WORLD_TOUR' ? 1900000 : scope === 'FESTIVAL' ? 300000 : 350000)
  ) {
    return 'mid';
  }

  return 'entry';
}

export function getTierAccessLabel(scope: ConcertScope, tier: TicketTier): string {
  const level = classifyTierLevel(scope, tier);
  const lower = tier.name.toLowerCase();

  if (scope === 'WORLD_TOUR') {
    if (level === 'vip') return 'Kursi Stadion VIP';
    if (level === 'mid') return 'Kursi Tribun Bawah';
    return 'Kursi Tribun Atas';
  }

  if (scope === 'FESTIVAL') {
    if (level === 'vip') return 'VIP Lounge & Semua Panggung';
    if (lower.includes('early')) return 'Masuk Awal Festival';
    return 'Akses Semua Panggung';
  }

  if (level === 'vip') return 'VIP Baris Depan';
  if (lower.includes('tribun') || lower.includes('seated') || lower.includes('silver')) {
    return 'Kursi Tribun';
  }
  return 'Area Berdiri';
}

function getConcertTierPerks(scope: ConcertScope, tier: TicketTier): string[] {
  const level = classifyTierLevel(scope, tier);
  const lower = tier.name.toLowerCase();
  const isSeated =
    lower.includes('tribun') || lower.includes('seated') || lower.includes('silver');

  if (scope === 'WORLD_TOUR') {
    if (level === 'vip') {
      return [
        'Jalur Fast-Track VIP & akses lounge/soundcheck',
        'Nomor kursi prioritas paling dekat panggung',
        'Lanyard eksklusif & merchandise edisi tur',
      ];
    }
    if (level === 'mid') {
      return [
        'Pandangan panggung strategis di zona tengah/depan',
        'Official wristband & jalur masuk gate khusus',
        'E-Ticket QR Code resmi 1x scan anti-duplikasi',
      ];
    }
    return [
      'Akses kursi tribun resmi sesuai nomor pilihan',
      'E-Ticket QR Code resmi 1x scan gerbang stadion',
      'Panduan pintu masuk (gate) & booth merchandise',
    ];
  }

  if (scope === 'FESTIVAL') {
    if (level === 'vip') {
      return [
        'Viewing deck VIP strategis & lounge ber-AC',
        'Jalur masuk Fast-Track tanpa antre panjang',
        'Lanyard resmi & voucher F&B area festival',
      ];
    }
    if (level === 'mid') {
      return [
        'Akses penuh seluruh panggung & kolaborasi artis',
        'Official festival wristband & zona F&B lengkap',
        'Check-in cepat E-Ticket QR di gerbang utama',
      ];
    }
    return [
      'Akses area festival & panggung utama',
      'Masuk sesuai jam buka gate kategori hemat',
      'E-Ticket QR Code resmi anti-duplikasi',
    ];
  }

  // Local Indonesia concerts
  if (level === 'vip') {
    return [
      'Baris paling depan dengan pandangan tanpa halangan',
      'Jalur Fast-Track VIP & lanyard eksklusif',
      'Merchandise resmi & akses prioritas registrasi',
    ];
  }

  if (level === 'mid') {
    return [
      isSeated
        ? 'Tempat duduk tribun bernyaman & pandangan jelas'
        : 'Zona berdiri lebih dekat ke panggung utama',
      'Jalur masuk khusus pemegang kategori menengah',
      'E-Ticket QR Code instan anti-duplikasi',
    ];
  }

  return [
    isSeated ? 'Area duduk standar di dalam venue' : 'Area berdiri panggung utama & area festival',
    'E-Ticket QR Code instan anti-duplikasi',
    'Check-in cepat di meja registrasi venue',
  ];
}

export function getEventVisuals(eventTitle: string): EventVisuals {
  const n = eventTitle.toLowerCase();

  if (n.includes('bts') || n.includes('bangtan')) {
    return {
      theme: 'bts',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'BTS',
      aliases: ['bts', 'bangtan', 'army', 'kpop', 'k-pop', 'love yourself'],
      genre: 'K-POP STADIUM',
      categoryLabel: 'WORLD TOUR • K-POP',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/bts-cover.jpg',
      gallery: BTS_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('my chemical romance') || n.includes('mcr') || n.includes('black parade')) {
    return {
      theme: 'mcr',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'My Chemical Romance',
      aliases: ['mcr', 'my chemical romance', 'gerard way', 'black parade', 'emo', 'rock'],
      genre: 'EMO / ROCK',
      categoryLabel: 'WORLD TOUR • ROCK',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/mcr-cover.jpg',
      gallery: MCR_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('avenged sevenfold') || n.includes('a7x') || n.includes('deathbat')) {
    return {
      theme: 'a7x',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'Avenged Sevenfold',
      aliases: ['a7x', 'avenged sevenfold', 'avenged', 'synyster', 'metal', 'heavy metal'],
      genre: 'HEAVY METAL',
      categoryLabel: 'WORLD TOUR • METAL',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/a7x-cover.jpg',
      gallery: A7X_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('oasis') || n.includes('gallagher') || n.includes('wonderwall')) {
    return {
      theme: 'oasis',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'Oasis',
      aliases: ['oasis', 'liam gallagher', 'noel gallagher', 'gallagher', 'wonderwall', 'britpop', 'reunion', 'definitely maybe', 'live 25'],
      genre: 'BRITPOP / ROCK',
      categoryLabel: 'WORLD TOUR • BRITPOP',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/oasis-cover.jpg',
      gallery: OASIS_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('tulus')) {
    return {
      theme: 'tulus',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Tulus',
      aliases: ['tulus', 'manusia', 'monokrom', 'pop indonesia'],
      genre: 'INDONESIAN POP',
      categoryLabel: 'LOKAL • POP',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-tulus.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('padi')) {
    return {
      theme: 'padi',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Padi Reborn',
      aliases: ['padi', 'padi reborn', 'sobat padi', 'piyu', 'rock lokal'],
      genre: 'ROCK LOKAL',
      categoryLabel: 'LOKAL • ROCK',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-padi.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('iwan fals')) {
    return {
      theme: 'iwanfals',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Iwan Fals',
      aliases: ['iwan fals', 'oi', 'fals', 'bento', 'legenda'],
      genre: 'LEGENDA LOKAL',
      categoryLabel: 'LOKAL • LEGENDA',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-iwanfals.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('denny caknan') || n.includes('happy asmara')) {
    return {
      theme: 'denny',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Denny Caknan & Happy Asmara',
      aliases: ['denny', 'denny caknan', 'happy asmara', 'koplo', 'pop jawa'],
      genre: 'POP JAWA',
      categoryLabel: 'LOKAL • POP JAWA',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-denny.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('bali sunset') || /\bbali\b/.test(n)) {
    return {
      theme: 'bali',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Bali Sunset Music Fest',
      aliases: ['bali', 'sunset', 'edm', 'festival', 'gwk', 'dipha barus', 'sid', 'niki', 'rich brian', 'agnez mo'],
      lineup: buildLineup(['Dipha Barus', 'Superman Is Dead', 'Isyana Sarasvati', 'NIKI', 'Rich Brian', 'Agnez Mo']),
      genre: 'MULTI-STAGE EDM & POP',
      categoryLabel: 'FESTIVAL • BALI',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/local-bali-fest.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('jogja') || n.includes('yogyakarta') || n.includes('indie')) {
    return {
      theme: 'jogja',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Jogja Indie Showcase',
      aliases: ['jogja', 'yogyakarta', 'indie', 'kridosono', 'sheila on 7', 'erk', 'barasuara', 'fiersa', 'mocca', 'kunto aji'],
      lineup: buildLineup(['Sheila on 7', 'Efek Rumah Kaca', 'Barasuara', 'Fiersa Besari', 'Mocca', 'Kunto Aji']),
      genre: 'INDIE & ROCK FEST',
      categoryLabel: 'FESTIVAL • JOGJA',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/local-jogja-indie.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  // === 8 New Multi-Artist Music Festivals ===
  if (n.includes('sampoerna fest') || n.includes('sampoerna')) {
    return {
      theme: 'sampoerna',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Sampoerna Fest 2027',
      aliases: ['sampoerna', 'sampoerna fest', 'senayan', 'fest', 'festival jakarta', 'mahalini', 'rizky febian', 'tiara'],
      lineup: buildLineup(['Hindia', 'Nadin Amizah', "Maliq & D'Essentials", 'Vierratale', 'Sal Priadi', 'Rizky Febian', 'Mahalini', 'Tiara Andini']),
      genre: 'MULTI-STAGE FEST',
      categoryLabel: 'FESTIVAL • JAKARTA',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-sampoerna.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('pestapora')) {
    return {
      theme: 'pestapora',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Pestapora 2027',
      aliases: ['pestapora', 'pesta pora', 'kemayoran', 'gambir expo', '3 day', 'multi stage', 'lyodra'],
      lineup: buildLineup(['Tulus', 'Dewa 19', 'Sheila on 7', 'Raisa', 'Slank', 'Reality Club', 'Sal Priadi', 'Lyodra']),
      genre: '3-DAY MUSIC FEST',
      categoryLabel: 'FESTIVAL • LINTAS GENERASI',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-pestapora.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('synchronize')) {
    return {
      theme: 'synchronize',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Synchronize Fest 2027',
      aliases: ['synchronize', 'syncfest', 'jiexpo', 'kemayoran', 'multi genre', 'erk', 'wsatcc'],
      lineup: buildLineup(['Efek Rumah Kaca', 'Barasuara', 'Seringai', 'White Shoes & The Couples Company', 'Kunto Aji', 'Burgerkill', 'Mocca', 'Hindia']),
      genre: 'MULTI-GENRE FEST',
      categoryLabel: 'FESTIVAL • INDONESIA',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-synchronize.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('we the fest') || n.includes('wtf')) {
    return {
      theme: 'wethefest',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'We The Fest 2027',
      aliases: ['we the fest', 'wtf', 'summer fest', 'senayan', 'gbk', 'ismaya', 'agnez mo'],
      lineup: buildLineup(['NIKI', 'Rich Brian', 'LANY', 'HONNE', 'Isyana Sarasvati', 'Dipha Barus', 'Mocca', 'Agnez Mo']),
      genre: 'SUMMER MUSIC & ARTS',
      categoryLabel: 'FESTIVAL • INTL & LOKAL',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-wethefest.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('soundrenaline')) {
    return {
      theme: 'soundrenaline',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Soundrenaline 2027',
      aliases: ['soundrenaline', 'ancol', 'carnaval', 'rock fest', 'metal fest', 'sid', 'judika'],
      lineup: buildLineup(['Noah', 'Padi Reborn', 'Gigi', 'Seringai', 'Burgerkill', 'Superman Is Dead', 'Judika', 'Slank']),
      genre: 'ROCK & ALT FEST',
      categoryLabel: 'FESTIVAL • ROCK',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-soundrenaline.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('prambanan')) {
    return {
      theme: 'prambanan',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Prambanan Jazz Fest 2027',
      aliases: ['prambanan', 'prambanan jazz', 'pjf', 'jazz', 'candi', 'jogja', 'andien'],
      lineup: buildLineup(['Kahitna', 'Yura Yunita', 'Afgan', "Maliq & D'Essentials", 'Ardhito Pramono', 'RAN', 'Indra Lesmana', 'Andien']),
      genre: 'JAZZ & SOUL FEST',
      categoryLabel: 'FESTIVAL • HERITAGE',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-prambanan.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('bandung soundwave') || n.includes('soundwave')) {
    return {
      theme: 'bandung-fest',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Bandung Soundwave Fest',
      aliases: ['soundwave', 'bandung fest', 'kiara artha', 'creative city', 'bandung', 'rossa', 'maudy'],
      lineup: buildLineup(['Mocca', 'Fiersa Besari', 'Rizky Febian', 'Kunto Aji', 'Reality Club', 'Rossa', 'Maudy Ayunda', 'Yura Yunita']),
      genre: 'INDIE & CREATIVE FEST',
      categoryLabel: 'FESTIVAL • BANDUNG',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-bandung.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  if (n.includes('surabaya loud')) {
    return {
      theme: 'surabaya-fest',
      scope: 'FESTIVAL',
      scopeLabel: 'FESTIVAL',
      artist: 'Surabaya Loud Fest 2027',
      aliases: ['surabaya loud', 'surabaya fest', 'grand city', 'jatim', 'sid', 'tompi', 'marion jola'],
      lineup: buildLineup(['Superman Is Dead', 'Denny Caknan', 'Burgerkill', 'Iwan Fals', 'JKT48', 'Padi Reborn', 'Tompi', 'Marion Jola']),
      genre: 'CROSS-GENRE ARENA FEST',
      categoryLabel: 'FESTIVAL • SURABAYA',
      tag: 'FESTIVAL',
      coverSrc: '/images/concerts/fest-surabaya.jpg',
      gallery: FESTIVAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('FESTIVAL', tier),
    };
  }

  // === 6 New World Tour Concerts ===
  if (n.includes('coldplay') || n.includes('spheres')) {
    return {
      theme: 'coldplay',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'Coldplay',
      aliases: ['coldplay', 'chris martin', 'music of the spheres', 'yellow', 'viva la vida', 'fix you'],
      genre: 'ALT ROCK / POP',
      categoryLabel: 'WORLD TOUR • STADIUM',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/coldplay-cover.jpg',
      gallery: COLDPLAY_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('linkin park') || n.includes('from zero')) {
    return {
      theme: 'linkinpark',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'Linkin Park',
      aliases: ['lp', 'linkin park', 'mike shinoda', 'emily armstrong', 'from zero', 'numb', 'in the end'],
      genre: 'NU METAL / ROCK',
      categoryLabel: 'WORLD TOUR • ROCK',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/linkinpark-cover.jpg',
      gallery: LINKINPARK_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('blackpink') || n.includes('born pink')) {
    return {
      theme: 'blackpink',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'BLACKPINK',
      aliases: ['bp', 'blackpink', 'blink', 'jennie', 'jisoo', 'rose', 'lisa', 'born pink', 'kpop', 'k-pop'],
      genre: 'K-POP STADIUM',
      categoryLabel: 'WORLD TOUR • K-POP',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/blackpink-cover.jpg',
      gallery: BLACKPINK_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('green day') || n.includes('saviors')) {
    return {
      theme: 'greenday',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'Green Day',
      aliases: ['green day', 'billie joe', 'dookie', 'american idiot', 'saviors', 'punk', 'punk rock'],
      genre: 'PUNK ROCK',
      categoryLabel: 'WORLD TOUR • PUNK',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/greenday-cover.jpg',
      gallery: GREENDAY_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('bruno mars') || n.includes('24k magic')) {
    return {
      theme: 'brunomars',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'Bruno Mars',
      aliases: ['bruno', 'bruno mars', '24k magic', 'hooligans', 'funk', 'rnb', 'uptown funk'],
      genre: 'FUNK / R&B POP',
      categoryLabel: 'WORLD TOUR • POP',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/brunomars-cover.jpg',
      gallery: BRUNOMARS_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  if (n.includes('john mayer') || n.includes('continuum')) {
    return {
      theme: 'johnmayer',
      scope: 'WORLD_TOUR',
      scopeLabel: 'WORLD TOUR',
      artist: 'John Mayer',
      aliases: ['john mayer', 'mayer', 'continuum', 'sob rock', 'blues', 'guitar', 'slow dancing'],
      genre: 'BLUES / POP ROCK',
      categoryLabel: 'WORLD TOUR • BLUES',
      tag: 'WORLD TOUR',
      coverSrc: '/images/concerts/johnmayer-cover.jpg',
      gallery: JOHNMAYER_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('WORLD_TOUR', tier),
    };
  }

  // === 9 New Local Indonesia Concerts ===
  if (n.includes('sheila on 7') || n.includes('sheila')) {
    return {
      theme: 'sheilaon7',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Sheila on 7',
      aliases: ['so7', 'sheila', 'sheila on 7', 'sheila gank', 'duta', 'sephia', 'medan'],
      genre: 'POP ROCK LOKAL',
      categoryLabel: 'LOKAL • POP ROCK',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-sheilaon7.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('dewa 19') || n.includes('dewa19')) {
    return {
      theme: 'dewa19',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Dewa 19',
      aliases: ['dewa', 'dewa 19', 'baladewa', 'ahmad dhani', 'kangen', 'palembang'],
      genre: 'ROCK LOKAL',
      categoryLabel: 'LOKAL • ROCK',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-dewa19.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('noah') || n.includes('peterpan')) {
    return {
      theme: 'noah',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Noah',
      aliases: ['noah', 'ariel', 'peterpan', 'sahabat noah', 'balikpapan'],
      genre: 'POP ROCK LOKAL',
      categoryLabel: 'LOKAL • POP ROCK',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-noah.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('slank')) {
    return {
      theme: 'slank',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Slank',
      aliases: ['slank', 'slankers', 'potlot', 'kaka', 'bimbim', 'padang'],
      genre: 'ROCK N ROLL',
      categoryLabel: 'LOKAL • ROCK',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-slank.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('raisa')) {
    return {
      theme: 'raisa',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Raisa',
      aliases: ['raisa', 'yourraisa', 'kali kedua', 'mantan terindah', 'pekanbaru'],
      genre: 'INDONESIAN POP',
      categoryLabel: 'LOKAL • POP',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-raisa.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('afgan')) {
    return {
      theme: 'afgan',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Afgan',
      aliases: ['afgan', 'afgansyah', 'afganisme', 'sadis', 'panah asmara', 'lampung'],
      genre: 'POP / R&B LOKAL',
      categoryLabel: 'LOKAL • POP R&B',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-afgan.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('jkt48')) {
    return {
      theme: 'jkt48',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'JKT48',
      aliases: ['jkt48', 'jkt 48', 'wota', 'idol', 'heavy rotation', 'malang'],
      genre: 'J-POP IDOL LOKAL',
      categoryLabel: 'LOKAL • IDOL',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-jkt48.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('kahitna')) {
    return {
      theme: 'kahitna',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Kahitna',
      aliases: ['kahitna', 'soulmate', 'yovie widianto', 'cantik', 'cerita cinta', 'manado'],
      genre: 'POP ROMANTIS',
      categoryLabel: 'LOKAL • POP',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-kahitna.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  if (n.includes('gigi') || n.includes('armand maulana')) {
    return {
      theme: 'gigi',
      scope: 'LOCAL',
      scopeLabel: 'TIKET LOKAL',
      artist: 'Gigi',
      aliases: ['gigi', 'armand maulana', 'dewa budjana', '11 januari', 'lombok', 'mataram'],
      genre: 'ROCK LOKAL',
      categoryLabel: 'LOKAL • ROCK',
      tag: 'LOKAL',
      coverSrc: '/images/concerts/local-gigi.jpg',
      gallery: LOCAL_SHARED_PHOTOS,
      getTierPerks: (tier) => getConcertTierPerks('LOCAL', tier),
    };
  }

  const isWorldTour =
    n.includes('world tour') ||
    n.includes('stadium tour') ||
    n.includes('global tour');
  const isFestival = !isWorldTour && (n.includes('fest') || n.includes('festival'));
  const fallbackScope: ConcertScope = isWorldTour ? 'WORLD_TOUR' : isFestival ? 'FESTIVAL' : 'LOCAL';

  return {
    theme: isWorldTour ? 'world' : isFestival ? 'festival' : 'local',
    scope: fallbackScope,
    scopeLabel: isWorldTour ? 'WORLD TOUR' : isFestival ? 'FESTIVAL' : 'TIKET LOKAL',
    artist: eventTitle,
    aliases: [],
    genre: isWorldTour ? 'WORLD TOUR' : isFestival ? 'MUSIC FESTIVAL' : 'LIVE CONCERT',
    categoryLabel: isWorldTour ? 'WORLD TOUR • LIVE' : isFestival ? 'FESTIVAL • MULTI-ARTIS' : 'LOKAL • LIVE',
    tag: isWorldTour ? 'WORLD TOUR' : isFestival ? 'FESTIVAL' : 'LOKAL',
    coverSrc: isWorldTour
      ? '/images/concerts/bts-cover.jpg'
      : isFestival
        ? '/images/concerts/fest-sampoerna.jpg'
        : '/images/concerts/local-crowd-1.jpg',
    gallery: isWorldTour ? BTS_PHOTOS : isFestival ? FESTIVAL_SHARED_PHOTOS : LOCAL_SHARED_PHOTOS,
    getTierPerks: (tier) => getConcertTierPerks(fallbackScope, tier),
  };
}

export function matchesBandSearch(event: EventItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const visuals = getEventVisuals(event.title);
  const province = extractProvince(event.location).toLowerCase();
  const haystacks = [
    event.title.toLowerCase(),
    event.location.toLowerCase(),
    event.description.toLowerCase(),
    province,
    visuals.artist.toLowerCase(),
    visuals.genre.toLowerCase(),
    visuals.scopeLabel.toLowerCase(),
    ...visuals.aliases,
    ...(visuals.lineup ?? []).map((g) => g.name.toLowerCase()),
  ];
  return haystacks.some((h) => h.includes(q));
}

export function getEventMonthKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  const d = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(d);
}
