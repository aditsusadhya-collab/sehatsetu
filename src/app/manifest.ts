import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SehatSetu — Rural Continuity of Care',
    short_name: 'SehatSetu',
    description: 'Rural healthcare continuity platform connecting village clinics, doctors, and pharmacies.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FBF8F0',
    theme_color: '#3C4818',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
