import { PrismaClient, Role, TicketStatus } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const GBK_SECTION_CODES: string[][] = [
  ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'],
  ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8'],
  ['Z1A', 'Z2A', 'Z3A', 'Z4A', 'Z5A', 'Z6A', 'Z7A', 'Z8A', 'Z9A', 'Z10A', 'Z11A', 'Z12A'],
];

const JIS_SECTION_CODES: string[][] = [
  ['VF1', 'VF2', 'VC1', 'VC2'],
  ['FL', 'FR', 'T1W', 'T1SW', 'T1SE', 'T1E'],
  ['W1', 'T2W', 'T2SW', 'T2SE', 'T2E', 'T3W', 'T3SW', 'T3SE', 'T3E', 'W2'],
];

const MADYA_SECTION_CODES: string[][] = [
  ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
  ['SL', 'SR', 'E1A', 'E1B', 'E1C', 'E1D', 'E1E', 'E1F'],
  ['S2B', 'S2A', 'E2A', 'E2B', 'E2C', 'E2D', 'E2E', 'E2F', 'N2A', 'N2B'],
];

const SYMPHONY_SECTION_CODES: string[][] = [
  ['F1', 'F2'],
  ['G1', 'G2', 'G3'],
  ['S1', 'S2', 'S3', 'S4'],
];

function getSectionGroupsForConcert(title: string, location: string): string[][] {
  const loc = location.toLowerCase();
  const t = title.toLowerCase();
  if (loc.includes('ice bsd')) {
    return SYMPHONY_SECTION_CODES;
  }
  if (loc.includes('jakarta international stadium') || loc.includes('jis')) {
    return JIS_SECTION_CODES;
  }
  if (loc.includes('stadion madya') || loc.includes('madya')) {
    return MADYA_SECTION_CODES;
  }
  if (loc.includes('gelora bung karno') || loc.includes('gbk')) {
    return GBK_SECTION_CODES;
  }
  return MADYA_SECTION_CODES;
}

const WORLD_TOUR_IDS = new Set([
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-00000000000b',
  '10000000-0000-4000-8000-00000000000c',
  '10000000-0000-4000-8000-00000000000d',
  '10000000-0000-4000-8000-00000000000e',
  '10000000-0000-4000-8000-00000000000f',
  '10000000-0000-4000-8000-000000000010',
]);

function generateSeatsForTier(sectionCodes: string[], totalQuota: number): string[] {
  const base = Math.floor(totalQuota / sectionCodes.length);
  const rem = totalQuota % sectionCodes.length;
  const seats: string[] = [];

  for (let i = 0; i < sectionCodes.length; i++) {
    const code = sectionCodes[i];
    const count = base + (i < rem ? 1 : 0);
    for (let n = 1; n <= count; n++) {
      seats.push(`${code}-${String(n).padStart(2, '0')}`);
    }
  }

  return seats;
}

function pickDemoBookedSeats(
  concertIndex: number,
  tierIndex: number,
  seats: string[],
): string[] {
  // VIP tier (~35%), Mid/Outer tiers (~25%) in realistic clusters of 2-3 adjacent seats
  const targetRatio = tierIndex === 0 ? 0.35 : 0.25;
  const targetCount = Math.max(2, Math.floor(seats.length * targetRatio));
  const selected = new Set<string>();

  let cursor = (concertIndex * 7 + tierIndex * 11 + 2) % seats.length;
  let guard = 0;

  while (selected.size < targetCount && guard < seats.length * 4) {
    const hash = (concertIndex * 31 + tierIndex * 17 + cursor * 13 + guard * 5) % 10;
    const clusterSize = hash < 4 ? 2 : hash < 6 ? 3 : 1;

    for (let offset = 0; offset < clusterSize && selected.size < targetCount; offset++) {
      const idx = (cursor + offset) % seats.length;
      selected.add(seats[idx]);
    }

    cursor = (cursor + clusterSize + 3 + (hash % 5)) % seats.length;
    guard++;
  }

  return Array.from(selected);
}

const CONCERTS = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    title: 'BTS — World Tour Live in Jakarta',
    description:
      'Konser stadion skala dunia BTS kembali menyapa ARMY Indonesia dalam produksi panggung 360 derajat, tata cahaya skala stadium, dan setlist penuh lagu hit dari berbagai era. Pastikan QR Code E-Ticket siap dipindai di gerbang Stadion GBK.',
    eventDate: new Date('2027-02-14T19:00:00+07:00'),
    location: 'Gelora Bung Karno Main Stadium, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000101', name: 'CAT 3 Tribun Atas', price: 1650000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000000102', name: 'CAT 1 Tribun Bawah', price: 2850000, totalQuota: 80 },
      { id: '10000000-0000-4000-8000-000000000103', name: 'VIP Soundcheck', price: 4500000, totalQuota: 25 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    title: 'My Chemical Romance (MCR) — The Black Parade World Tour',
    description:
      'Gerard Way, Frank Iero, Ray Toro, dan Mikey Way membawakan The Black Parade secara utuh di Jakarta International Stadium lengkap dengan efek piroteknik, kostum teatrikal, dan anthem emo-rock legendaris.',
    eventDate: new Date('2027-03-06T19:30:00+07:00'),
    location: 'Jakarta International Stadium (JIS), DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000201', name: 'CAT 2 Tribun Atas', price: 1450000, totalQuota: 100 },
      { id: '10000000-0000-4000-8000-000000000202', name: 'CAT 1 Tribun Bawah', price: 2350000, totalQuota: 60 },
      { id: '10000000-0000-4000-8000-000000000203', name: 'VIP Black Parade', price: 3800000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    title: 'Avenged Sevenfold (A7X) — Life Is But a Dream... World Tour',
    description:
      'M. Shadows, Synyster Gates, Zacky Vengeance, Johnny Christ, dan Brooks Wackerman mengguncang Stadion Madya GBK dengan aransemen heavy metal, solo gitar ikonik, dan visual LED sinematik.',
    eventDate: new Date('2027-03-27T20:00:00+07:00'),
    location: 'Stadion Madya GBK, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000301', name: 'CAT 2 Tribun Atas', price: 1350000, totalQuota: 90 },
      { id: '10000000-0000-4000-8000-000000000302', name: 'CAT 1 Tribun Bawah', price: 2200000, totalQuota: 50 },
      { id: '10000000-0000-4000-8000-000000000303', name: 'VIP Deathbat', price: 3500000, totalQuota: 15 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    title: 'Oasis — Live Reunion World Tour',
    description:
      "Reuni bersejarah Liam dan Noel Gallagher akhirnya menyapa penggemar Indonesia! Oasis membawakan anthem Britpop legendaris seperti Wonderwall, Don't Look Back in Anger, Champagne Supernova, dan Live Forever dalam produksi panggung arena penuh energi.",
    eventDate: new Date('2027-04-18T19:00:00+07:00'),
    location: 'ICE BSD Hall 5-6, Banten',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000401', name: 'Tribun Silver', price: 1150000, totalQuota: 80 },
      { id: '10000000-0000-4000-8000-000000000402', name: 'Gold Wonderwall', price: 1950000, totalQuota: 45 },
      { id: '10000000-0000-4000-8000-000000000403', name: 'VIP Baris Depan', price: 3200000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    title: 'Tulus — Tur Manusia Lokal Bandung',
    description:
      'Konser intim skala lokal di Kota Bandung menghadirkan Tulus dengan iringan musisi lengkap dan tata akustik hangat untuk merayakan lagu-lagu dari album Manusia hingga Monokrom.',
    eventDate: new Date('2027-01-24T19:30:00+07:00'),
    location: 'Eldorado Dome, Bandung, Jawa Barat',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000501', name: 'Festival Lokal', price: 250000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000000502', name: 'Tribun Nyaman', price: 450000, totalQuota: 60 },
      { id: '10000000-0000-4000-8000-000000000503', name: 'VIP Intimate Front', price: 750000, totalQuota: 25 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    title: 'Padi Reborn — Konser Lokal Surabaya',
    description:
      'Malam nostalgia bersama Sobat Padi di Surabaya! Padi Reborn membawakan tembang terbaik seperti Sobat, Begitu Indah, dan Kasih Tak Sampai dengan kualitas audio panggung penuh.',
    eventDate: new Date('2027-02-07T19:00:00+07:00'),
    location: 'Jatim International Expo, Surabaya, Jawa Timur',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000601', name: 'Reguler Lokal', price: 200000, totalQuota: 100 },
      { id: '10000000-0000-4000-8000-000000000602', name: 'Golden Standing', price: 380000, totalQuota: 50 },
      { id: '10000000-0000-4000-8000-000000000603', name: 'VIP Sobat Padi', price: 650000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000007',
    title: 'Iwan Fals — Konser Lokal Makassar',
    description:
      'Panggung rakyat dan silaturahmi lintas generasi bersama sang legenda Iwan Fals di Lapangan Karebosi Makassar. Terbuka untuk penonton lokal dengan tiket terjangkau.',
    eventDate: new Date('2027-02-21T19:00:00+07:00'),
    location: 'Lapangan Karebosi, Makassar, Sulawesi Selatan',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000701', name: 'Tiket Lokal Reguler', price: 150000, totalQuota: 150 },
      { id: '10000000-0000-4000-8000-000000000702', name: 'Front Stage Standing', price: 300000, totalQuota: 60 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000008',
    title: 'Denny Caknan & Happy Asmara — Panggung Lokal Semarang',
    description:
      'Goyang bersama ribuan penonton Jawa Tengah di panggung spesial Denny Caknan dan Happy Asmara. Lengkap dengan area kuliner lokal dan gate check-in QR super cepat.',
    eventDate: new Date('2027-03-14T19:30:00+07:00'),
    location: 'PRPP Convention Center, Semarang, Jawa Tengah',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000801', name: 'Festival Lokal', price: 125000, totalQuota: 140 },
      { id: '10000000-0000-4000-8000-000000000802', name: 'VIP Depan Panggung', price: 275000, totalQuota: 40 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000009',
    title: 'Bali Sunset Music Fest — Edisi Lokal Bali',
    description:
      'Festival musik outdoor sore hingga malam di kawasan Garuda Wisnu Kencana menampilkan Dipha Barus, Superman Is Dead, Isyana Sarasvati, NIKI, Rich Brian, dan Agnez Mo dengan instalasi visual bernuansa budaya Bali.',
    eventDate: new Date('2027-04-04T17:30:00+08:00'),
    location: 'GWK Cultural Park, Badung, Bali',
    tiers: [
      { id: '10000000-0000-4000-8000-000000000901', name: '1-Day Local Pass', price: 220000, totalQuota: 110 },
      { id: '10000000-0000-4000-8000-000000000902', name: 'VIP Sunset Deck', price: 550000, totalQuota: 30 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000000a',
    title: 'Jogja Indie Showcase — Malam Lokal Yogyakarta',
    description:
      'Festival musik multi-artis di Stadion Kridosono menghadirkan Sheila on 7, Efek Rumah Kaca, Barasuara, Fiersa Besari, Mocca, dan Kunto Aji dalam satu malam penuh energi.',
    eventDate: new Date('2027-04-25T18:30:00+07:00'),
    location: 'Stadion Kridosono, DI Yogyakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001001', name: 'Early Entry Lokal', price: 95000, totalQuota: 130 },
      { id: '10000000-0000-4000-8000-000000001002', name: 'Festival Reguler', price: 165000, totalQuota: 80 },
      { id: '10000000-0000-4000-8000-000000001003', name: 'Backstage Pass', price: 350000, totalQuota: 15 },
    ],
  },
  // === 6 New World Tour Concerts ===
  {
    id: '10000000-0000-4000-8000-00000000000b',
    title: 'Coldplay — Music of the Spheres World Tour',
    description:
      'Gelora Bung Karno kembali bermandikan lautan LED wristband dalam tur dunia ikonik Coldplay. Nikmati aksi panggung 360 derajat, konfeti bintang, kembang api stadium, dan lagu-lagu hit dari Yellow hingga A Sky Full of Stars.',
    eventDate: new Date('2027-05-08T19:30:00+07:00'),
    location: 'Gelora Bung Karno Main Stadium, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001101', name: 'CAT 3 Tribun Atas', price: 1750000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000001102', name: 'CAT 1 Tribun Bawah', price: 3100000, totalQuota: 80 },
      { id: '10000000-0000-4000-8000-000000001103', name: 'VIP Ultimate Spheres', price: 4950000, totalQuota: 24 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000000c',
    title: 'Linkin Park — From Zero World Tour',
    description:
      'Era baru Linkin Park bersama Mike Shinoda dan Emily Armstrong hadir di Jakarta International Stadium! Bersiaplah menyanyikan anthem legendaris In the End, Numb, hingga katalog terbaru From Zero dengan tata panggung arena penuh laser.',
    eventDate: new Date('2027-05-22T20:00:00+07:00'),
    location: 'Jakarta International Stadium (JIS), DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001201', name: 'CAT 2 Tribun Atas', price: 1550000, totalQuota: 100 },
      { id: '10000000-0000-4000-8000-000000001202', name: 'CAT 1 Tribun Bawah', price: 2650000, totalQuota: 60 },
      { id: '10000000-0000-4000-8000-000000001203', name: 'VIP From Zero', price: 4200000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000000d',
    title: 'BLACKPINK — Born Pink Encore World Tour',
    description:
      'Jisoo, Jennie, Rosé, dan Lisa menghadirkan pertunjukan encore skala stadion dengan produksi panggung pink-and-black megah, koreografi ikonik, serta live band penuh untuk seluruh BLINK di Stadion GBK.',
    eventDate: new Date('2027-06-05T19:00:00+07:00'),
    location: 'Gelora Bung Karno Main Stadium, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001301', name: 'CAT 3 Tribun Atas', price: 1650000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000001302', name: 'CAT 1 Tribun Bawah', price: 2950000, totalQuota: 80 },
      { id: '10000000-0000-4000-8000-000000001303', name: 'VIP Born Pink', price: 4650000, totalQuota: 24 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000000e',
    title: 'Green Day — The Saviors World Tour',
    description:
      'Billie Joe Armstrong, Mike Dirnt, dan Tré Cool membakar panggung Stadion Madya GBK dalam perayaan punk-rock penuh energi, piroteknik, serta setlist klasik dari Dookie, American Idiot, hingga Saviors.',
    eventDate: new Date('2027-06-19T19:30:00+07:00'),
    location: 'Stadion Madya GBK, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001401', name: 'CAT 2 Tribun Atas', price: 1350000, totalQuota: 90 },
      { id: '10000000-0000-4000-8000-000000001402', name: 'CAT 1 Tribun Bawah', price: 2250000, totalQuota: 50 },
      { id: '10000000-0000-4000-8000-000000001403', name: 'VIP Dookie Lounge', price: 3600000, totalQuota: 18 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000000f',
    title: 'Bruno Mars — 24K Magic Encore World Tour',
    description:
      'Rasakan groove funk, soul, dan R&B kelas dunia bersama Bruno Mars dan The Hooligans di Jakarta International Stadium. Deretan brass section live dan setlist penuh hit siap membuat seluruh stadion bergoyang.',
    eventDate: new Date('2027-07-03T20:00:00+07:00'),
    location: 'Jakarta International Stadium (JIS), DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001501', name: 'CAT 3 Tribun Atas', price: 1600000, totalQuota: 100 },
      { id: '10000000-0000-4000-8000-000000001502', name: 'CAT 1 Tribun Bawah', price: 2800000, totalQuota: 60 },
      { id: '10000000-0000-4000-8000-000000001503', name: 'VIP 24K Gold', price: 4800000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000010',
    title: 'John Mayer — Solo & Trio World Tour',
    description:
      'Malam gitar blues-pop intim dan berkelas bersama John Mayer di ICE BSD Hall. Menampilkan sesi akustik solo hingga aransemen elektrik Trio dari album Continuum, Sob Rock, dan Room for Squares.',
    eventDate: new Date('2027-07-17T19:30:00+07:00'),
    location: 'ICE BSD Hall 5-6, Banten',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001601', name: 'Tribun Silver Hall', price: 1250000, totalQuota: 80 },
      { id: '10000000-0000-4000-8000-000000001602', name: 'Gold Continuum', price: 2150000, totalQuota: 45 },
      { id: '10000000-0000-4000-8000-000000001603', name: 'VIP Akustik Depan', price: 3500000, totalQuota: 20 },
    ],
  },
  // === 9 New Local Indonesia Concerts ===
  {
    id: '10000000-0000-4000-8000-000000000011',
    title: 'Sheila on 7 — Tunggu Aku di Medan',
    description:
      'Sheila on 7 menyapa Sheila Gank Sumatera Utara dalam konser nostalgia penuh kehangatan di Lapangan Benteng Medan. Nyanyikan bersama Sephia, Dan, dan Sebuah Kisah Klasik di bawah langit malam Medan.',
    eventDate: new Date('2027-05-02T19:00:00+07:00'),
    location: 'Lapangan Benteng, Medan, Sumatera Utara',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001701', name: 'Festival Lokal', price: 225000, totalQuota: 140 },
      { id: '10000000-0000-4000-8000-000000001702', name: 'Tribun Sheila Gank', price: 425000, totalQuota: 70 },
      { id: '10000000-0000-4000-8000-000000001703', name: 'VIP Front Stage', price: 750000, totalQuota: 25 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000012',
    title: 'Dewa 19 — Pesta Rakyat Lokal Palembang',
    description:
      'Konser akbar bersama Baladewa di Jakabaring Sport City Palembang! Dewa 19 membawakan katalog legendaris dari Kangen, Roman Picisan, hingga Separuh Nafas dengan tata suara panggung kolosal.',
    eventDate: new Date('2027-05-15T19:30:00+07:00'),
    location: 'Jakabaring Sport City, Palembang, Sumatera Selatan',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001801', name: 'Festival B Baladewa', price: 195000, totalQuota: 150 },
      { id: '10000000-0000-4000-8000-000000001802', name: 'Festival A Front', price: 375000, totalQuota: 75 },
      { id: '10000000-0000-4000-8000-000000001803', name: 'VIP Pandawa Lima', price: 680000, totalQuota: 25 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000013',
    title: 'Noah — Konser Lokal Balikpapan',
    description:
      'Sahabat Noah Kalimantan Timur berkumpul di BSCC Dome Balikpapan untuk menikmati aksi panggung megah penuh visual sinematik dan deretan lagu hit lintas generasi dari Noah.',
    eventDate: new Date('2027-05-29T20:00:00+08:00'),
    location: 'BSCC Dome, Balikpapan, Kalimantan Timur',
    tiers: [
      { id: '10000000-0000-4000-8000-000000001901', name: 'Festival Reguler', price: 210000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000001902', name: 'Golden Standing', price: 390000, totalQuota: 60 },
      { id: '10000000-0000-4000-8000-000000001903', name: 'VIP Sahabat Noah', price: 690000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000014',
    title: 'Slank — Panggung Damai Lokal Padang',
    description:
      'Energi rock n roll legendaris Potlot mengguncang GOR H. Agus Salim Padang! Malam kebersamaan penuh pesan damai dan anthem abadi seperti Ku Tak Bisa serta Terlalu Manis untuk seluruh Slankers.',
    eventDate: new Date('2027-06-12T19:00:00+07:00'),
    location: 'GOR H. Agus Salim, Padang, Sumatera Barat',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002001', name: 'Festival Slankers', price: 150000, totalQuota: 160 },
      { id: '10000000-0000-4000-8000-000000002002', name: 'Front Pit Potlot', price: 320000, totalQuota: 60 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000015',
    title: 'Raisa — Intimate Live Lokal Pekanbaru',
    description:
      'Pertunjukan solo intim nan elegan bersama Raisa di SKA Co Ex Pekanbaru. Nikmati vokal jernih, aransemen orkestra minimalis, dan suasana dekat bagi YourRaisa di Riau.',
    eventDate: new Date('2027-06-26T19:30:00+07:00'),
    location: 'SKA Co Ex, Pekanbaru, Riau',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002101', name: 'Silver Seated', price: 240000, totalQuota: 110 },
      { id: '10000000-0000-4000-8000-000000002102', name: 'Gold Intimate', price: 450000, totalQuota: 55 },
      { id: '10000000-0000-4000-8000-000000002103', name: 'VIP YourRaisa', price: 780000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000016',
    title: 'Afgan — Harmoni Lokal Lampung',
    description:
      'Afgan hadir menyapa penggemar di PKOR Way Halim Bandar Lampung membawakan deretan lagu pop-R&B terbaik seperti Sadis, Terima Kasih Cinta, dan Panah Asmara dengan iringan band penuh.',
    eventDate: new Date('2027-07-10T19:00:00+07:00'),
    location: 'PKOR Way Halim, Bandar Lampung, Lampung',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002201', name: 'Festival Lokal', price: 165000, totalQuota: 130 },
      { id: '10000000-0000-4000-8000-000000002202', name: 'VIP Afganisme', price: 350000, totalQuota: 45 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000017',
    title: 'JKT48 — Summer Festival Lokal Malang',
    description:
      'Keseruan festival musim panas bersama member JKT48 di Graha Cakrawala Malang! Lengkap dengan setlist spesial, chanting meriah, area booth merchandise resmi, dan akses Hi-Touch VIP.',
    eventDate: new Date('2027-07-24T18:30:00+07:00'),
    location: 'Graha Cakrawala, Malang, Jawa Timur',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002301', name: 'Festival Theater', price: 185000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000002302', name: 'Front Standing', price: 360000, totalQuota: 60 },
      { id: '10000000-0000-4000-8000-000000002303', name: 'VIP Hi-Touch Pass', price: 650000, totalQuota: 25 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000018',
    title: 'Kahitna — Malam Romansa Lokal Manado',
    description:
      'Suasana penuh cinta bersama Kahitna dan formasi vokalis ikonik di Grand Kawanua Convention Manado. Siapkan suara terbaikmu untuk sing-along Cantik, Cerita Cinta, dan Mantan Terindah.',
    eventDate: new Date('2027-08-07T19:30:00+08:00'),
    location: 'Grand Kawanua Convention, Manado, Sulawesi Utara',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002401', name: 'Silver Soulmate', price: 230000, totalQuota: 110 },
      { id: '10000000-0000-4000-8000-000000002402', name: 'Gold Seated', price: 440000, totalQuota: 55 },
      { id: '10000000-0000-4000-8000-000000002403', name: 'VIP Front Row', price: 760000, totalQuota: 20 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000019',
    title: 'Gigi — Tur Rock Lokal Lombok',
    description:
      'Armand Maulana dan Gigi membawa hentakan panggung rock penuh karisma ke Eks Bandara Selaparang, Mataram. Konser terbuka tepi pulau Lombok dengan gate check-in QR super cepat.',
    eventDate: new Date('2027-08-21T19:00:00+08:00'),
    location: 'Eks Bandara Selaparang, Mataram, Nusa Tenggara Barat',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002501', name: 'Festival Lokal', price: 160000, totalQuota: 140 },
      { id: '10000000-0000-4000-8000-000000002502', name: 'Front Stage Standing', price: 330000, totalQuota: 55 },
    ],
  },
  // === 8 New Multi-Artist Music Festivals ===
  {
    id: '10000000-0000-4000-8000-00000000001a',
    title: 'Sampoerna Fest 2027 — Jakarta Edition',
    description:
      "Festival musik multi-panggung terbesar di Jakarta Selatan menghadirkan deretan guest star papan atas: Hindia, Nadin Amizah, Maliq & D'Essentials, Vierratale, Sal Priadi, Rizky Febian, Mahalini, dan Tiara Andini. Lengkap dengan area kuliner, art installation, dan booth komunitas.",
    eventDate: new Date('2027-04-10T15:00:00+07:00'),
    location: 'Plaza Timur Senayan, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002601', name: 'Early Entry Festival', price: 185000, totalQuota: 180 },
      { id: '10000000-0000-4000-8000-000000002602', name: 'Festival GA Pass', price: 325000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000002603', name: 'VIP Festival Deck', price: 650000, totalQuota: 40 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000001b',
    title: 'Pestapora 2027 — 3-Day Multi-Stage Music Festival',
    description:
      'Selebrasi musik lintas generasi paling meriah di Gambir Expo Kemayoran! Menampilkan Tulus, Dewa 19, Sheila on 7, Raisa, Slank, Reality Club, Sal Priadi, dan Lyodra dalam belasan panggung kolaboratif.',
    eventDate: new Date('2027-09-18T14:00:00+07:00'),
    location: 'Gambir Expo Kemayoran, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002701', name: '1-Day Festival Pass', price: 275000, totalQuota: 200 },
      { id: '10000000-0000-4000-8000-000000002702', name: '3-Day All-Access Pass', price: 695000, totalQuota: 120 },
      { id: '10000000-0000-4000-8000-000000002703', name: 'VIP Pestapora Lounge', price: 1250000, totalQuota: 35 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000001c',
    title: 'Synchronize Fest 2027 — Multi-Genre Indonesia',
    description:
      'Festival musik nasional tahunan yang mempertemukan musisi lintas genre dan dekade: Efek Rumah Kaca, Barasuara, Seringai, White Shoes & The Couples Company, Kunto Aji, Burgerkill, Mocca, dan Hindia.',
    eventDate: new Date('2027-10-02T14:00:00+07:00'),
    location: 'JIExpo Kemayoran, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002801', name: 'Daily Pass Festival', price: 265000, totalQuota: 180 },
      { id: '10000000-0000-4000-8000-000000002802', name: '3-Day Synchronize Pass', price: 650000, totalQuota: 110 },
      { id: '10000000-0000-4000-8000-000000002803', name: 'VIP Stage Access', price: 1150000, totalQuota: 30 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000001d',
    title: 'We The Fest 2027 — Summer Music & Arts',
    description:
      'Festival musim panas berskala internasional di kawasan GBK Senayan dengan perpaduan lineup global & lokal: NIKI, Rich Brian, LANY, HONNE, Isyana Sarasvati, Dipha Barus, Mocca, dan Agnez Mo.',
    eventDate: new Date('2027-07-31T15:00:00+07:00'),
    location: 'GBK Sports Complex Senayan, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000002901', name: 'GA 1-Day Pass', price: 590000, totalQuota: 160 },
      { id: '10000000-0000-4000-8000-000000002902', name: 'GA 3-Day Weekend Pass', price: 1450000, totalQuota: 90 },
      { id: '10000000-0000-4000-8000-000000002903', name: 'VIB Very Important Banana', price: 2450000, totalQuota: 30 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000001e',
    title: 'Soundrenaline 2027 — Loud & Free Music Fest',
    description:
      'Panggung rock, metal, dan alternatif tepi pantai Carnaval Ancol menampilkan Noah, Padi Reborn, Gigi, Seringai, Burgerkill, Superman Is Dead, Judika, dan Slank dalam produksi sound system & laser skala besar.',
    eventDate: new Date('2027-08-28T15:00:00+07:00'),
    location: 'Carnaval Ancol, DKI Jakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000003001', name: '1-Day Rock Fest Pass', price: 295000, totalQuota: 180 },
      { id: '10000000-0000-4000-8000-000000003002', name: '2-Day Full Festival Pass', price: 525000, totalQuota: 100 },
      { id: '10000000-0000-4000-8000-000000003003', name: 'VIP Pit & Lounge', price: 980000, totalQuota: 35 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-00000000001f',
    title: 'Prambanan Jazz Fest 2027 — Heritage Stage',
    description:
      "Harmoni musik jazz, pop, dan soul di pelataran megah Candi Prambanan bersama Kahitna, Yura Yunita, Afgan, Maliq & D'Essentials, Ardhito Pramono, RAN, Indra Lesmana, dan Andien.",
    eventDate: new Date('2027-07-04T15:30:00+07:00'),
    location: 'Pelataran Candi Prambanan, DI Yogyakarta',
    tiers: [
      { id: '10000000-0000-4000-8000-000000003101', name: 'Festival Candi Pass', price: 250000, totalQuota: 160 },
      { id: '10000000-0000-4000-8000-000000003102', name: 'Special Show Tribune', price: 550000, totalQuota: 75 },
      { id: '10000000-0000-4000-8000-000000003103', name: 'VIP Heritage Diamond', price: 1100000, totalQuota: 25 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000020',
    title: 'Bandung Soundwave Fest 2027 — Creative City',
    description:
      'Festival musik indie dan kreatif kebanggaan Kota Bandung di Kiara Artha Park menampilkan Mocca, Fiersa Besari, Rizky Febian, Kunto Aji, Reality Club, Rossa, Maudy Ayunda, dan Yura Yunita.',
    eventDate: new Date('2027-06-13T15:00:00+07:00'),
    location: 'Kiara Artha Park, Bandung, Jawa Barat',
    tiers: [
      { id: '10000000-0000-4000-8000-000000003201', name: 'Early Bird Festival', price: 145000, totalQuota: 170 },
      { id: '10000000-0000-4000-8000-000000003202', name: 'Regular All-Stage Pass', price: 245000, totalQuota: 110 },
      { id: '10000000-0000-4000-8000-000000003203', name: 'VIP Backstage Deck', price: 495000, totalQuota: 30 },
    ],
  },
  {
    id: '10000000-0000-4000-8000-000000000021',
    title: 'Surabaya Loud Fest 2027 — East Java Arena',
    description:
      'Festival lintas skena Jawa Timur di Grand City Convex Surabaya mempertemukan Superman Is Dead, Denny Caknan, Burgerkill, Iwan Fals, JKT48, Padi Reborn, Tompi, dan Marion Jola dalam satu arena penuh energi.',
    eventDate: new Date('2027-08-14T15:00:00+07:00'),
    location: 'Grand City Convex, Surabaya, Jawa Timur',
    tiers: [
      { id: '10000000-0000-4000-8000-000000003301', name: 'Festival Crowd Pass', price: 155000, totalQuota: 180 },
      { id: '10000000-0000-4000-8000-000000003302', name: 'Front Pit Festival', price: 295000, totalQuota: 90 },
      { id: '10000000-0000-4000-8000-000000003303', name: 'VIP Arena Pass', price: 560000, totalQuota: 30 },
    ],
  },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Demo seed requires ALLOW_DEMO_SEED=true and a nonproduction environment.');
  }
  // Never mix demo provisioning with existing customer transactions.
  if (await prisma.order.count() > 0) {
    throw new Error('Demo seed refused: this database already contains orders. Use an isolated demo database.');
  }
  const developerHash = await bcrypt.hash('Developer123!', 10);
  const panitiaHash = await bcrypt.hash('Panitia123!', 10);
  const participantHash = await bcrypt.hash('Peserta123!', 10);
  const audienceHash = await bcrypt.hash('Audience123!', 10);

  const developer = await prisma.user.upsert({
    where: { email: 'developer@tixflow.test' },
    update: { name: 'TixFlow Developer', role: Role.SUPER_ADMIN, isActive: true },
    create: {
      name: 'TixFlow Developer',
      email: 'developer@tixflow.test',
      passwordHash: developerHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });

  const panitia = await prisma.user.upsert({
    where: { email: 'panitia@tixflow.test' },
    update: { name: 'TixFlow Live Promoter', isActive: true },
    create: {
      name: 'TixFlow Live Promoter',
      email: 'panitia@tixflow.test',
      passwordHash: panitiaHash,
      role: Role.PANITIA,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'peserta@tixflow.test' },
    update: { name: 'Raka Pratama' },
    create: {
      name: 'Raka Pratama',
      email: 'peserta@tixflow.test',
      passwordHash: participantHash,
      role: Role.PARTICIPANT,
    },
  });

  const audience = await prisma.user.upsert({
    where: { email: 'audience@tixflow.test' },
    update: { name: 'TixFlow Stadium Audience' },
    create: {
      name: 'TixFlow Stadium Audience',
      email: 'audience@tixflow.test',
      passwordHash: audienceHash,
      role: Role.PARTICIPANT,
    },
  });

  // Upsert World Tour & Local Indonesia concerts
  let totalSeededSeats = 0;
  for (let concertIdx = 0; concertIdx < CONCERTS.length; concertIdx++) {
    const concert = CONCERTS[concertIdx];
    await prisma.event.upsert({
      where: { id: concert.id },
      update: {
        title: concert.title,
        description: concert.description,
        eventDate: concert.eventDate,
        location: concert.location,
        createdBy: developer.id,
        managedBy: panitia.id,
      },
      create: {
        id: concert.id,
        title: concert.title,
        description: concert.description,
        eventDate: concert.eventDate,
        location: concert.location,
        createdBy: developer.id,
        managedBy: panitia.id,
      },
    });

    for (const tier of concert.tiers) {
      await prisma.ticketTier.upsert({
        where: { id: tier.id },
        update: {
          name: tier.name,
          price: tier.price,
          totalQuota: tier.totalQuota,
        },
        create: {
          id: tier.id,
          eventId: concert.id,
          name: tier.name,
          price: tier.price,
          totalQuota: tier.totalQuota,
          remainingQuota: tier.totalQuota,
        },
      });
    }

    // Seed realistic booked stadium seats ONLY for World Tour concerts
    if (WORLD_TOUR_IDS.has(concert.id)) {
      const sectionGroups = getSectionGroupsForConcert(concert.title, concert.location);
      const tiersDesc = [...concert.tiers].sort((a, b) => b.price - a.price);

      for (let tierIdx = 0; tierIdx < tiersDesc.length; tierIdx++) {
        const tier = tiersDesc[tierIdx];
        const sectionCodes = sectionGroups[Math.min(tierIdx, sectionGroups.length - 1)];
        const allSeats = generateSeatsForTier(sectionCodes, tier.totalQuota);
        const demoBooked = pickDemoBookedSeats(concertIdx, tierIdx, allSeats);

        const existingSeats = await prisma.ticket.findMany({
          where: {
            tierId: tier.id,
            seatNumber: { not: null },
            status: { not: TicketStatus.CANCELLED },
          },
          select: { seatNumber: true },
        });
        const existingSet = new Set(existingSeats.map((s) => s.seatNumber));

        const missingSeats = demoBooked.filter((seat) => !existingSet.has(seat));
        if (missingSeats.length > 0) {
          await prisma.ticket.createMany({
            data: missingSeats.map((seatNumber) => ({
              userId: audience.id,
              tierId: tier.id,
              seatNumber,
              status: TicketStatus.VALID,
            })),
            skipDuplicates: true,
          });
        }

        const activeCount = await prisma.ticket.count({
          where: {
            tierId: tier.id,
            status: { not: TicketStatus.CANCELLED },
          },
        });
        await prisma.ticketTier.update({
          where: { id: tier.id },
          data: { remainingQuota: Math.max(0, tier.totalQuota - activeCount) },
        });

        totalSeededSeats += activeCount;
      }
    }
  }

  console.log(
    `Seed completed cleanly (${CONCERTS.length} World Tour & Local Indonesia concerts, ${totalSeededSeats} active World Tour seat bookings synced).`,
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
