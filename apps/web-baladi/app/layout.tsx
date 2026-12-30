import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/alexandria/600.css';
import '@fontsource/alexandria/800.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'طبلية · بلدي', description: 'اللمة تطلب، والمطبخ يسمع',
  manifest: '/manifest.webmanifest', icons: { icon: '/icon.svg', apple: '/icon.svg' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#163C32' };
// The API address comes from the server's environment at request time, so one build runs anywhere.
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  const config = JSON.stringify({ api: process.env.API_URL || '', web: process.env.PUBLIC_WEB_URL || '' }).replace(/</g, '\\u003c');
  return (
    <html lang="ar" dir="rtl">
      <head><script dangerouslySetInnerHTML={{ __html: `window.__TABLIYA__=${config}` }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
