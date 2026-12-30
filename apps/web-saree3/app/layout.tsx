import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/changa/600.css';
import '@fontsource/changa/800.css';
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/700.css';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'طبلية · سريع', description: 'اللمة تطلب، والمطبخ يسمع',
  manifest: '/manifest.webmanifest', icons: { icon: '/icon.svg', apple: '/icon.svg' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#FFD100' };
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
