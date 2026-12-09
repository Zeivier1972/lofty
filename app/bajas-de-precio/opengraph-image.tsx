/**
 * The 1200x630 card Facebook, Instagram, WhatsApp and X show when the
 * /bajas-de-precio link is posted or used in an ad.
 */

import { ImageResponse } from "next/og"

export const runtime = "nodejs"
export const alt =
  "Casas que bajaron de precio en Miami y el Sur de la Florida, actualizadas del MLS, con alertas gratis"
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
          background: "linear-gradient(135deg, #4C0519 0%, #881337 55%, #9F1239 100%)",
          padding: "64px 72px",
          color: "#FFFFFF",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 680 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: "#FECDD3", fontWeight: 600 }}>
            ACTUALIZADO DEL MLS · SUR DE LA FLORIDA
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 70, fontWeight: 700, lineHeight: 1.06 }}>
            Bajaron de precio
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 32, color: "rgba(255,255,255,.9)", lineHeight: 1.3 }}>
            Casas en venta con rebaja, de la más grande a la más chica. Alertas gratis por correo.
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 24, color: "#FECDD3" }}>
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
          <div style={{ display: "flex", fontSize: 22, color: "#FECDD3" }}>Antes</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 40, fontWeight: 700 }}><span style={{ textDecoration: "line-through" }}>$4__,___</span></div>
          <div style={{ display: "flex", height: 2, background: "rgba(255,255,255,.25)", margin: "22px 0" }} />
          <div style={{ display: "flex", fontSize: 22, color: "#FECDD3" }}>Ahora</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 40, fontWeight: 700 }}>$3__,___</div>
        </div>
      </div>
    ),
    size,
  )
}
