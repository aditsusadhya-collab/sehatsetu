import type { MetadataRoute } from 'next';
import { BRAND } from '@/lib/brand';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND.en} — Rural Continuity of Care`,
    short_name: BRAND.en,
    description: BRAND.description,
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
      {
        src: '/logo.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
