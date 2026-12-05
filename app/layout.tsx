import type { Metadata, Viewport } from "next";
import { DEFAULT_LANGUAGE } from "@/lib/i18n/languages";
import "./globals.css";

export const metadata: Metadata = {
  title: "योजना साथी | Yojana Saathi",
  description: "बोलकर सरकारी योजनाएँ खोजें। Find Indian government schemes by speaking in your own language.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1b3a8a",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={DEFAULT_LANGUAGE}>
      <body>{children}</body>
    </html>
  );
}
