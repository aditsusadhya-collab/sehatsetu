import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/emergency', '/login', '/register'],
        disallow: ['/api/', '/patient/', '/health-worker/', '/doctor/', '/pharmacy/', '/admin/'],
      },
    ],
  };
}
