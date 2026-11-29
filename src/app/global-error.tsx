"use client"

// -----------------------------------------------------------------------
// Last-resort boundary — renders when even the app shell is broken
// (layout itself crashed). No shell imports here BY DESIGN: it must be
// able to render standalone. Plain bilingual text, retry + home.
// -----------------------------------------------------------------------
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#fdfaf3",
          fontFamily: "system-ui, sans-serif",
          padding: "1.5rem",
        }}
      >
        <div
          style={{
            maxWidth: 420,
            width: "100%",
            border: "1px solid rgba(180,40,40,0.3)",
            borderRadius: 18,
            background: "#fff",
            padding: "2rem",
            textAlign: "center",
          }}
          role="alert"
        >
          <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.22em", color: "#8a6a1f" }}>
            QUIZSCHOOL — ERROR
          </p>
          <h1 style={{ margin: "0.5rem 0 0", fontSize: 22, color: "#1c2b1e" }}>
            Something broke badly
          </h1>
          <p style={{ margin: "0.75rem 0 0", fontSize: 14, lineHeight: 1.6, color: "#5a6a5e" }}>
            The app could not start. Try again — or open{" "}
            <a href="/" style={{ color: "#32734a", fontWeight: 600 }}>the home page</a>.
            <br />
            <span lang="ne" style={{ color: "#5a6a5e" }}>
              एप सुरु हुन सकेन — फेरि प्रयास गर्नुहोस् वा गृह पृष्ठ खोल्नुहोस्।
            </span>
          </p>
          <div style={{ marginTop: "1.25rem", display: "flex", gap: "0.5rem", justifyContent: "center" }}>
            <button
              onClick={reset}
              style={{
                padding: "0.65rem 1.25rem",
                borderRadius: 10,
                border: "none",
                background: "#32734a",
                color: "#fff",
                fontSize: 15,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                padding: "0.65rem 1.25rem",
                borderRadius: 10,
                border: "1px solid #c8d2c9",
                color: "#1c2b1e",
                fontSize: 15,
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Home
            </a>
          </div>
          {error.digest && (
            <p style={{ marginTop: "0.75rem", fontSize: 11, color: "#8a938c" }}>
              Problem code: <span style={{ fontFamily: "monospace" }}>{error.digest}</span>
            </p>
          )}
        </div>
      </body>
    </html>
  )
}
