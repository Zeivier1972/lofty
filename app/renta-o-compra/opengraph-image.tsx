/**
 * The 1200x630 card Facebook, Instagram, WhatsApp and X show when the
 * /renta-o-compra link is posted or used in an ad.
 */

import { ImageResponse } from "next/og"

export const runtime = "nodejs"
export const alt =
  "Calculadora gratis en español: ¿rentar o comprar casa en Miami y el Sur de la Florida? Compara tu renta con el pago de una casa propia"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          background: "linear-gradient(135deg, #134E4A 0%, #115E59 55%, #0F766E 100%)",
          padding: "64px 72px",
          color: "#FFFFFF",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 680 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: "#99F6E4", fontWeight: 600 }}>
            CALCULADORA · SUR DE LA FLORIDA
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 70, fontWeight: 700, lineHeight: 1.06 }}>
            ¿Rentar o comprar?
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 32, color: "rgba(255,255,255,.9)", lineHeight: 1.3 }}>
            Con lo que pagas de renta podrías tener tu casa. Haz la cuenta en 1 minuto.
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 24, color: "#99F6E4" }}>
            Gratis · En español · Catherine Gomez Realtor
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            width: 340,
            background: "rgba(255,255,255,.1)",
            borderRadius: 28,
            padding: 34,
            alignSelf: "center",
          }}
        >
          <div style={{ display: "flex", fontSize: 22, color: "#99F6E4" }}>Tu renta</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 40, fontWeight: 700 }}>$_,___ / mes</div>
          <div style={{ display: "flex", height: 2, background: "rgba(255,255,255,.25)", margin: "22px 0" }} />
          <div style={{ display: "flex", fontSize: 22, color: "#99F6E4" }}>Casa que podrías pagar</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 40, fontWeight: 700 }}>$___,___</div>
        </div>
      </div>
    ),
    size,
  )
}
