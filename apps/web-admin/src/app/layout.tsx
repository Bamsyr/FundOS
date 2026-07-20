import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FundOS Admin',
  description: 'Platform operations, compliance, and oversight.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
