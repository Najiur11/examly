import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Inter, Noto_Sans_Arabic, Noto_Sans_Bengali, Space_Grotesk } from "next/font/google";
import "katex/dist/katex.min.css";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { LangProvider } from "@/components/i18n";
import { dictFor, getLang } from "@/lib/i18n-server";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
// Bangla text (Inter has no Bangla letters)
const bengali = Noto_Sans_Bengali({ variable: "--font-bengali", subsets: ["bengali"], weight: ["400", "600", "700"] });
// Arabic letters (Chinese uses the system font, which every device has)
const arabic = Noto_Sans_Arabic({ variable: "--font-arabic", subsets: ["arabic"], weight: ["400", "600", "700"] });
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

// Applies the saved text size (see components/a11y.tsx) before the first paint
const textSizeScript = `try{var s=localStorage.getItem("examly-text-size");if(s==="112"||s==="125")document.documentElement.style.fontSize=s+"%";var t=localStorage.getItem("examly-theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark");var l=(document.cookie.match(/(?:^|; )lang=(bn|zh|es|ar)/)||[])[1];if(l){document.documentElement.lang=l;document.documentElement.dir=l==="ar"?"rtl":"ltr"}}catch(e){}`;

export const metadata: Metadata = {
  title: "Examly",
  description: "Online exams that grade themselves.",
  appleWebApp: { capable: true, title: "Examly", statusBarStyle: "default" },
};

export const viewport = { themeColor: "#3346e0" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${bengali.variable} ${arabic.variable} h-full antialiased`}
      // the script below may set a saved text size before React loads
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: textSizeScript }} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <ServiceWorkerRegister />
        <Suspense fallback={null}>
          <LangRoot>{children}</LangRoot>
        </Suspense>
      </body>
    </html>
  );
}

// Reads the language cookie once and gives every page its dictionary
async function LangRoot({ children }: { children: ReactNode }) {
  const lang = await getLang();
  return (
    <LangProvider lang={lang} dict={dictFor(lang)}>
      {children}
    </LangProvider>
  );
}
