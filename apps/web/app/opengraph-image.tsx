import { ImageResponse } from "next/og";

export const alt = "Mnalesh — Ethiopian online marketplace";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "linear-gradient(135deg, #FEF0EA 0%, #FAFAF8 60%)", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 24, background: "#E8622A", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 64, fontWeight: 800 }}>M</div>
          <div style={{ fontSize: 80, fontWeight: 800, color: "#1C1C1A" }}>Mnalesh</div>
        </div>
        <div style={{ marginTop: 32, fontSize: 40, color: "#2D2D2D", maxWidth: 900 }}>Everything you need, from sellers you trust.</div>
        <div style={{ marginTop: 24, fontSize: 28, color: "#6B6860" }}>Ethiopia’s multilingual marketplace · Secure Chapa payments</div>
      </div>
    ),
    size,
  );
}
