import type { Metadata } from 'next';
import { Abel, Playfair_Display, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import '@xterm/xterm/css/xterm.css';
import { TooltipProvider } from '@/components/ui/tooltip';
import { QueryProvider } from '@/components/query-provider';

const fontSans = Abel({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: '400',
});

const fontSerif = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-serif',
});

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
});

const siteTitle = 'CloudTerm | A Linux terminal in your browser';
const description =
  'Sign in with GitHub to start a temporary Ubuntu workspace and use a Bash terminal right in your browser.';

export const metadata: Metadata = {
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  title: { default: siteTitle, template: '%s | CloudTerm' },
  description,
  icons: { icon: { url: '/cloudterm.svg', type: 'image/svg+xml' } },
  openGraph: {
    type: 'website',
    siteName: 'CloudTerm',
    title: siteTitle,
    description,
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable} antialiased`}
      >
        <QueryProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
