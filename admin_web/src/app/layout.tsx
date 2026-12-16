import type { Metadata } from "next";
import { ACTIVE_FIREBASE_CONFIG } from "@/lib/project-config";
import "./globals.css";

import { ActionConfirmationHost } from "@/components/action-confirmation-dialog";
import { LANGUAGE_BOOT_SCRIPT } from "@/lib/language";

const CUSTOMER_TITLE = "Send a barrel, boxes or a car to West Africa | Laawol";
const CUSTOMER_DESCRIPTION =
  "Tell us what you’re sending. Shipping businesses send you a price on WhatsApp. Nothing to pay now.";

export const metadata: Metadata = {
  // Deliberately no `title` here. The App Router writes a metadata <title>
  // during hydration, and that write lands after any effect a console can run
  // - so a static title here silently wins and every subdomain ends up with
  // the same tab name. Each console sets its own via useConsoleDocumentTitle
  // (lib/document-title.ts); the static fallback lives in the <title> tag in
  // this file's <head>, which React leaves alone.
  // One static export serves the customer, business and admin hosts, so the
  // text a link preview or a search result reads is customer-first. Each
  // console still sets its own tab title at runtime (document-title.ts).
  description: CUSTOMER_DESCRIPTION,
  other: {
    google: "notranslate",
  },
  // Small icons (32/48 px, 180 px for iOS), each far under 30 KB. The 1 MB
  // /logo.png stays for the app's own header images.
  icons: {
    icon: [
      { url: "/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-48.png", sizes: "48x48", type: "image/png" },
    ],
    shortcut: "/icon-32.png",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Laawol",
    title: CUSTOMER_TITLE,
    description: CUSTOMER_DESCRIPTION,
    url: "https://customer.laawoldigital.com/",
    // 1536 x 1024 (at least 1200 wide); shown at 1200 x 630 by the platforms.
    images: [{ url: "https://laawoldigital.com/assets/home/delivery-conakry.jpg", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: CUSTOMER_TITLE,
    description: CUSTOMER_DESCRIPTION,
    images: ["https://laawoldigital.com/assets/home/delivery-conakry.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the boot script below sets `lang` (and, for a
    // French page, data-lang-pending) on this element before React hydrates.
    <html className="notranslate" lang="en" translate="no" suppressHydrationWarning>
      <head>
        {/* Before first paint: pick the language and, when it is French, keep
            the page hidden until french-dom-runtime has translated it. */}
        <script dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOT_SCRIPT }} />
        {/* Pre-hydration fallback only. Written as a plain tag rather than
            metadata.title so React does not re-assert it over the runtime
            title each console sets for itself. */}
        <title>{CUSTOMER_TITLE}</title>
        {/* Open the connections the first server call needs while the page's
            code is still downloading: reCAPTCHA (App Check) and the
            functions host. Saves a few round trips on "Send a package". */}
        <link rel="preconnect" href="https://www.google.com" />
        <link rel="preconnect" href="https://www.gstatic.com" crossOrigin="" />
        <link rel="preconnect" href={`https://us-central1-${ACTIVE_FIREBASE_CONFIG.projectId}.cloudfunctions.net`} crossOrigin="" />
        <link rel="dns-prefetch" href="https://firestore.googleapis.com" />
        {/* Visitor analytics for the customer site only; the file itself
            checks the address and does nothing anywhere else. */}
        <script src="/customer-analytics.js" defer />
      </head>
      <body>
        {children}
        {/* Mounted once for every console so confirmImportantAction always
            has somewhere to ask, on any route. */}
        <ActionConfirmationHost />
      </body>
    </html>
  );
}
