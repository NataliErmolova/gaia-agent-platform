import type { Metadata, Viewport } from 'next';
import { firaGO } from './fonts';
import './globals.css';
import './brand.css';
import { ShellGate } from '@/components/demo/ShellGate';

export const metadata: Metadata = {
  title: 'Control Tower · AI agents on TBC',
  description: 'Every agent action checked against real data before it reaches TBC or the customer',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

// The saved theme goes on before the first paint, so there is no flash. Light unless the person chose dark.
const themeScript = `(function(){try{var t=localStorage.getItem('ct-theme');if(t!=='dark'&&t!=='light')t='light';document.documentElement.classList.add(t)}catch(e){document.documentElement.classList.add('light')}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${firaGO.className} min-h-screen bg-bg-solid-base text-text-primary antialiased`} suppressHydrationWarning>
        <ShellGate>{children}</ShellGate>
      </body>
    </html>
  );
}
