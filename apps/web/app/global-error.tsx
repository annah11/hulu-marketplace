"use client";

/** Last-resort boundary when the root layout itself fails; must render its own <html>. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0, background: "#FAFAF8", color: "#1C1C1A" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24 }}>Mnalesh is having trouble</h1>
          <p style={{ color: "#6B6860" }}>Please try again in a moment.</p>
          <button onClick={reset} style={{ marginTop: 16, background: "#E8622A", color: "#fff", border: 0, borderRadius: 10, padding: "10px 18px", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
