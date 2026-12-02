import type { Metadata, Viewport } from 'next';
import CrewApp from './CrewApp';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Busmo Crew | Your AI crew for work and life',
  description:
    'Build a crew of AI teammates you can name and shape. Ask them anything, hire them for jobs, and nothing is sent, ordered or paid without your approval.',
  manifest: '/crew.webmanifest',
  applicationName: 'Busmo Crew',
  icons: {
    icon: [
      { url: '/crew/app/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/crew/app/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/crew/app/apple-touch-icon.png', sizes: '180x180' }],
  },
  appleWebApp: {
    capable: true,
    title: 'Busmo Crew',
    statusBarStyle: 'default',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f8fa' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0f14' },
  ],
};

export default function Page() {
  return <CrewApp />;
}
