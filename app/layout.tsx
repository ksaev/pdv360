import type { Metadata, Viewport } from "next";
import { Inter, Montserrat, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { SwRegister } from "@/components/sw-register";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["600", "700", "800"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "PDV 360", template: "%s · PDV 360" },
  description: "PDV 360 by KSTA GROUP — Toutes vos opérations. Un seul contrôle. Dépôts, retraits, caisses, commissions et reçus vérifiables.",
  applicationName: "PDV 360",
  authors: [{ name: "KSTA GROUP" }],
  appleWebApp: { capable: true, title: "PDV 360", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0B1F44" },
    { media: "(prefers-color-scheme: dark)", color: "#050B1A" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" suppressHydrationWarning className={`${inter.variable} ${montserrat.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          {children}
          <Toaster richColors position="top-center" />
        </ThemeProvider>
        <SwRegister />
      </body>
    </html>
  );
}
