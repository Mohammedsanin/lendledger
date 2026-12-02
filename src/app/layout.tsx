import type { Metadata, Viewport } from "next";
import { Rubik } from "next/font/google";
import "./globals.css";

const rubik = Rubik({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "LendLedger", template: "%s · LendLedger" },
  description: "Track money lent from slice borrow and remind friends before the EMI date.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0a0a0c", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`dark ${rubik.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
