/**
 * The 1200x630 card Facebook, Instagram, WhatsApp and X show when the
 * /inversion/oferta-de-la-semana link is posted or used in an ad.
 */

import { ImageResponse } from "next/og"

export const runtime = "nodejs"
export const alt =
  "Oferta de inversión de la semana en el Sur de la Florida: renta estimada, cap rate y flujo de caja"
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
          background: "linear-gradient(135deg, #022C22 0%, #064E3B 55%, #065F46 100%)",
          padding: "64px 72px",
          color: "#FFFFFF",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 680 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: "#A7F3D0", fontWeight: 600 }}>
            PARA INVERSIONISTAS · SUR DE LA FLORIDA
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 62, fontWeight: 700, lineHeight: 1.06 }}>
            Oferta de inversión de la semana
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 32, color: "rgba(255,255,255,.9)", lineHeight: 1.3 }}>
            La casa del MLS cuya renta mejor paga sus gastos, con los números. Cada lunes por correo.
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 24, color: "#A7F3D0" }}>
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
          <div style={{ display: "flex", fontSize: 22, color: "#A7F3D0" }}>Renta estimada</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 40, fontWeight: 700 }}>$2,___/mes</div>
          <div style={{ display: "flex", height: 2, background: "rgba(255,255,255,.25)", margin: "22px 0" }} />
          <div style={{ display: "flex", fontSize: 22, color: "#A7F3D0" }}>Cap rate</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: 40, fontWeight: 700 }}>_._%</div>
        </div>
      </div>
    ),
    size,
  )
}
