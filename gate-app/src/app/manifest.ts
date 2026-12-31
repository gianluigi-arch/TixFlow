import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TixFlow Gate — Scanner Hari-H',
    short_name: 'TixFlow Gate',
    description: 'Portal khusus petugas gerbang untuk validasi QR E-Ticket konser TixFlow.',
    start_url: '/',
    display: 'standalone',
    background_color: '#121110',
    theme_color: '#121110',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
