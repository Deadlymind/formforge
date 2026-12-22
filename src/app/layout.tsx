import type { Metadata, Viewport } from "next";
import { Commissioner, Courier_Prime } from "next/font/google";
import { Arrive } from "@/kit/Arrive";
import { Frame } from "@/site/Frame";
import { site } from "@/site/info";
import { LanguageRuntime } from "./language";
import "@/site/base.css";
import "@/site/frame.css";

// One family in three voices: flared for what is printed large, plain for text,
// slanted for notes. What has been typed into a field is set in a typewriter face.
const text = Commissioner({ subsets: ["latin"], axes: ["FLAR", "VOLM", "slnt"], variable: "--font-text", display: "swap" });
const typed = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-typed", display: "swap" });

const title = "FormForge — Turn a PDF into a fillable form";
const picture = { url: "/social/en.png", width: 1200, height: 630 };
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title,
  description: site.description,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: { title, description: site.description, url: "/", siteName: site.name, type: "website", images: [picture] },
  twitter: { card: "summary_large_image", images: [picture] },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#dbeadc" },
    { media: "(prefers-color-scheme: dark)", color: "#11261d" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${typed.variable}`} suppressHydrationWarning>
      <body>
        <Arrive />
        <Frame>{children}</Frame>
        <LanguageRuntime />
      </body>
    </html>
  );
}
