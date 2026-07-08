import type { Metadata } from 'next';
import { JetBrains_Mono, Sora } from 'next/font/google';
import { FounderNav } from '@/components/FounderNav';
import './globals.css';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sora',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FundOS Founder | Build, publish & raise',
  description:
    'Create your project, generate an investor-ready dossier, publish it and share it with matching investors — all driven by the FundOS founder agent.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sora.variable} ${jetbrains.variable}`}>
      <body className="font-body antialiased min-h-screen">
        <FounderNav />
        {children}
      </body>
    </html>
  );
}
