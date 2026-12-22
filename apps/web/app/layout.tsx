import type { Metadata, Viewport } from "next";
import { Noto_Sans_Ethiopic, Plus_Jakarta_Sans } from "next/font/google";
import { BRAND } from "@mnalesh/validators";
import { Providers } from "@/components/providers";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const ethiopic = Noto_Sans_Ethiopic({ subsets: ["ethiopic"], variable: "--font-noto-ethiopic", display: "swap", weight: ["400", "500", "600", "700"] });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${BRAND.name} — Ethiopian online marketplace`, template: `%s · ${BRAND.name}` },
  description: `${BRAND.tagline} Shop clothing, coffee, electronics and more from approved Ethiopian sellers. Search in English or Amharic and pay securely with Chapa.`,
  applicationName: BRAND.name,
  keywords: ["Mnalesh", "ምናለሽ", "Ethiopia", "marketplace", "online shopping", "Addis Ababa", "Chapa", "Telebirr"],
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: "Ethiopia's multilingual marketplace. Approved sellers, secure Chapa payments.",
    locale: "en_ET",
    alternateLocale: ["am_ET"],
  },
  twitter: { card: "summary_large_image", title: BRAND.name, description: BRAND.tagline },
};

export const viewport: Viewport = { themeColor: "#E8622A", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${ethiopic.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
