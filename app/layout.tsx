import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Transcript App',
  description: 'Audio transcription with speaker labels and AI summary',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-gray-50 min-h-screen">{children}</body>
    </html>
  );
}
