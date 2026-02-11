import type { Metadata } from "next";
import Link from "next/link";

import { ArcadeProvider } from "@/components/arcade-provider";

import "./globals.css";

export const metadata: Metadata = {
  title: "ai-arcade",
  description: "A mobile/desktop friendly arcade for AI-generated HTML games.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ArcadeProvider>
          <div className="site-shell">
            <header className="site-header">
              <Link href="/" className="brand">
                ai-arcade
              </Link>
              <nav>
                <Link href="/">Home</Link>
              </nav>
            </header>

            <main className="site-main">{children}</main>
          </div>
        </ArcadeProvider>
      </body>
    </html>
  );
}
