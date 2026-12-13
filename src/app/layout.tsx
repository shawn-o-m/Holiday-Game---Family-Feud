import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { VersionFooter } from "@/components/VersionFooter";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Holiday Face-Off",
  description: "A survey party game for family holidays",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        {children}
        <VersionFooter />
      </body>
    </html>
  );
}
