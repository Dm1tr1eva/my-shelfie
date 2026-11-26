import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import { AppFrame } from "@/components/app-frame";
import { FlashToast } from "@/components/flash-toast";
import { LocaleEffects } from "@/components/locale-effects";
import { AuthProvider } from "@/lib/auth-context";
import { APP_NAME } from "@/lib/brand";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "A home library and a wishlist for people who collect books in series.",
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#192b51",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
  panel,
}: Readonly<{
  children: React.ReactNode;
  panel: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <LocaleEffects />
        <AuthProvider>
          <AppFrame>{children}</AppFrame>
          {panel}
          <FlashToast />
        </AuthProvider>
      </body>
    </html>
  );
}
