import type { Metadata } from 'next';
import './globals.css';

import { getBrandConfig } from '@/lib/env';

export function generateMetadata(): Metadata {
  const brand = getBrandConfig();
  return {
    title: {
      default: `${brand.name} — ${brand.tagline}`,
      template: `%s · ${brand.name}`,
    },
    description: 'Upload HTML proposals & decks, track client engagement and forwards, edit inline, and review with Figma-style comments.',
    robots: { index: false, follow: false },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-dvh bg-canvas text-ink">{children}</body>
    </html>
  );
}
