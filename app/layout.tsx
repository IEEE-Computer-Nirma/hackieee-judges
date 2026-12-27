import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Lexend } from "next/font/google";
import { Motion } from "@/components/motion";
import "./globals.css";

const lexend = Lexend({ variable: "--font-lexend", subsets: ["latin"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: { default: "Judging | HackIEEE 2027", template: "%s | HackIEEE 2027 judging" },
  description: "Judging portal for the HackIEEE 2027 software engineering track.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0b0906", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${lexend.variable} ${plexMono.variable}`}>
      <body className="font-sans">
        <Motion>{children}</Motion>
      </body>
    </html>
  );
}
