/**
 * The 1200x630 card Facebook, Instagram, WhatsApp and X show when the
 * /ayuda-pago-inicial link is posted or used in an ad.
 */

import { ImageResponse } from "next/og"

export const runtime = "nodejs"
export const alt =
  "Buscador gratis en español: ayuda para el pago inicial y los gastos de cierre para tu primera casa en Florida"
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
          background: "linear-gradient(135deg, #1E1B4B 0%, #312E81 55%, #3730A3 100%)",
          padding: "64px 72px",
          color: "#FFFFFF",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 680 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: "#C7D2FE", fontWeight: 600 }}>
            BUSCADOR GRATIS · FLORIDA
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 62, fontWeight: 700, lineHeight: 1.06 }}>
            ¿No tienes para la entrada?
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 32, color: "rgba(255,255,255,.9)", lineHeight: 1.3 }}>
            Encuentra la ayuda para el pago inicial que podría aplicarte. 7 preguntas.
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 24, color: "#C7D2FE" }}>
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
          <div style={{ display: "flex", fontSize: 22, color: "#C7D2FE" }}>Estado · Condado</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 32, fontWeight: 700 }}>Hometown Heroes</div>
          <div style={{ display: "flex", height: 2, background: "rgba(255,255,255,.25)", margin: "22px 0" }} />
          <div style={{ display: "flex", fontSize: 22, color: "#C7D2FE" }}>Préstamo</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 32, fontWeight: 700 }}>VA · FHA + regalo</div>
        </div>
      </div>
    ),
    size,
  )
}
