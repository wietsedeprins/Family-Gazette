import { colors } from '@fgos/design';
import type { Metadata, Viewport } from 'next';
import { Caprasimo, Nunito_Sans } from 'next/font/google';
import type { CSSProperties, ReactNode } from 'react';
import { CookieQuestion } from './cookie-question';
import './globals.css';

const display = Caprasimo({ weight: '400', subsets: ['latin'], variable: '--font-display' });
const body = Nunito_Sans({ subsets: ['latin'], variable: '--font-body' });

export const metadata: Metadata = {
  title: 'Family Gazette: goed nieuws valt in de bus',
  description:
    'Jullie sturen foto’s en verhalen. Family Gazette bezorgt ze als krant bij oma, opa, of wie je maar mist.',
};

export const viewport: Viewport = { themeColor: colors.night };

const palette = Object.fromEntries(
  Object.entries(colors).map(([name, value]) => [`--${name}`, value]),
) as CSSProperties;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nl-BE" className={`${display.variable} ${body.variable}`} style={palette}>
      <body>
        {children}
        <CookieQuestion />
      </body>
    </html>
  );
}
