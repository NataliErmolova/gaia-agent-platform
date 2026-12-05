import type { Metadata } from "next";
import { Suspense } from "react";
import { Nav, NavFallback } from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Control Tower",
  description: "Monitoring and control for AI agents that pay through TBC",
};

// Applies the saved theme before first paint, so there is no flash.
const themeScript = `try{var t=localStorage.getItem("ct-theme");if(t&&t!=="system")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark" aria-hidden>◎</span>
              <div>
                <div className="brand-name">Control Tower</div>
                <div className="brand-sub muted">AI agents on TBC</div>
              </div>
            </div>
            <Suspense fallback={<NavFallback />}>
              <Nav />
            </Suspense>
          </aside>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
