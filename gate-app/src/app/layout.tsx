import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TixFlow Gate — Scanner Petugas Hari-H',
  description:
    'Web kerja mandiri khusus petugas gerbang untuk pemindaian dan validasi QR E-Ticket peserta konser.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#121110',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('tixflow_gate_theme');if(t==='light'){document.documentElement.dataset.theme='light';document.documentElement.classList.remove('dark');}else{document.documentElement.dataset.theme='dark';document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-[100dvh] bg-[var(--bg-canvas)] font-sans text-[var(--text-primary)] transition-colors duration-200">
        {children}
      </body>
    </html>
  );
}
