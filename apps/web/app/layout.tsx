import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Family Gazette',
  description: 'De familiekrant waar iedereen aan meeschrijft, op papier en digitaal.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nl-BE">
      <body>{children}</body>
    </html>
  );
}
