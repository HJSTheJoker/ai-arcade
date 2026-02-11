import type { Metadata } from "next";
import Image from "next/image";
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
                <span className="brand-wrap">
                  <Image
                    src="/branding/logo.png"
                    alt="AI Arcade logo"
                    width={44}
                    height={44}
                    className="brand-logo"
                    priority
                  />
                  <span className="brand-text">ai-arcade</span>
                </span>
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
