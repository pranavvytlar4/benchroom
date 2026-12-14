import { ImageResponse } from "next/og";

export const alt = "Benchroom";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background:
            "radial-gradient(circle at 20% 15%, rgba(124, 108, 255, 0.28), transparent 45%), radial-gradient(circle at 85% 75%, rgba(34, 211, 238, 0.18), transparent 45%), #07080d",
          color: "#f4f5fa",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 22,
            fontWeight: 600,
            color: "#9499ad",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <svg width="28" height="35" viewBox="0 0 32 40" fill="#f4f5fa">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M4 4.5A2.5 2.5 0 0 1 6.5 2H17.5A6.5 6.5 0 0 1 17.5 15H6.5A2.5 2.5 0 0 1 4 12.5V4.5ZM11 6.5A1.5 1.5 0 0 0 9.5 8V9A1.5 1.5 0 0 0 11 10.5H16.5A2 2 0 0 0 16.5 6.5H11Z"
              />
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M4 20A2.5 2.5 0 0 1 6.5 17.5H19A7.5 7.5 0 0 1 19 32.5H6.5A2.5 2.5 0 0 1 4 30V20ZM11.5 22A2 2 0 0 0 9.5 24V26A2 2 0 0 0 11.5 28H18.5A3 3 0 0 0 18.5 22H11.5Z"
              />
              <rect x="7.5" y="31" width="3.8" height="7.5" rx="1.9" />
              <rect x="14.5" y="31" width="3.8" height="7.5" rx="1.9" />
            </svg>
            <span style={{ color: "#f4f5fa" }}>Benchroom</span>
          </div>
          <span style={{ color: "#7c6cff" }}>Department &amp; Section Hub</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div
            style={{
              fontSize: 66,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: "-0.035em",
            }}
          >
            One Unified Workspace for Notes, PPTs, Schedules &amp; Projects.
          </div>
          <div style={{ fontSize: 28, color: "#9499ad" }}>
            Streamline notes, class schedules, PPT reviews, and student projects across every department and section.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "28px",
            borderTop: "1px solid rgba(255,255,255,0.1)",
            paddingTop: "24px",
            fontSize: 20,
            color: "#9499ad",
          }}
        >
          <span>Structure</span>
          <span>Notes &amp; Slides</span>
          <span>Schedules</span>
          <span>GitHub Teams</span>
          <span>Share Links</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
