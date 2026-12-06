/** The 1200x630 rental card shared by /rentas and /rentas/[city]. */

import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }

export function rentalCard(place: string) {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex", flexDirection: "column", justifyContent: "center",
          width: "100%", height: "100%", padding: "64px 80px", color: "#FFFFFF",
          background: "linear-gradient(135deg, #134E4A 0%, #115E59 55%, #0F766E 100%)",
        }}
      >
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 4, color: "#99F6E4", fontWeight: 600 }}>
          RENTAS · SOUTH FLORIDA
        </div>
        <div style={{ display: "flex", marginTop: 22, fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>
          {`Rentas en ${place}`}
        </div>
        <div style={{ display: "flex", marginTop: 24, fontSize: 32, color: "rgba(255,255,255,.88)", lineHeight: 1.3 }}>
          Apartamentos y casas disponibles. Te enviamos opciones según tu presupuesto.
        </div>
        <div style={{ display: "flex", marginTop: 36, fontSize: 26, color: "#99F6E4" }}>
          En español · Catherine Gomez Realtor
        </div>
      </div>
    ),
    size,
  )
}
