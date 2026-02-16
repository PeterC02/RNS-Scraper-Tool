import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RNS Correction Scraper — Lead Generator",
  description:
    "Scrapes RNS announcements for corrections, replacements, and amendments to generate compliance software leads.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background antialiased">{children}</body>
    </html>
  );
}
