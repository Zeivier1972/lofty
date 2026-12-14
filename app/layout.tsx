import type { Metadata } from "next"
import { inter as interFont } from "@/app/fonts"
import Script from "next/script"
import "./globals.css"
import { Toaster } from "@/components/ui/toaster"
import PwaRegister from "@/components/pwa-register"
import SofiaChat from "@/components/sofia-chat"
import VibePixel from "@/components/vibe-pixel"

const inter = interFont

const FB_PIXEL_ID = "1180899323373437"

export const metadata: Metadata = {
  title: "Catherine Gomez Realtor — Miami Real Estate",
  description: "Find your dream home in Miami with Catherine Gomez, your trusted Florida Realtor.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Casai",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#1a3a5c" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Casai" />
        <link rel="apple-touch-icon" href="/icons/icon.svg" />
        <link rel="manifest" href="/manifest.json" />
        <Script id="fb-pixel" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${FB_PIXEL_ID}');
            fbq('track', 'PageView');
          `}
        </Script>
        <noscript>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img height="1" width="1" style={{display:"none"}}
            src={`https://www.facebook.com/tr?id=${FB_PIXEL_ID}&ev=PageView&noscript=1`}
            alt=""
          />
        </noscript>
      </head>
      <body className={inter.className}>
        {children}
        <Toaster />
        <PwaRegister />
        {/* Vibe (TV ads) pixel: public pages only, see the component. */}
        <VibePixel />
        {/* WhatsApp line Sofía answers on (number only, not a secret). */}
        <SofiaChat waNumber={(process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER || "+13052830872").replace(/\D/g, "")} />
      </body>
    </html>
  )
}
