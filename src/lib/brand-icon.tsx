import { ImageResponse } from "next/og";

/**
 * Generates a PNG app icon containing the Benchroom mark at the requested square pixel size.
 */
export function createBenchroomIconResponse(px: number): ImageResponse {
  const radius = Math.round(px * 0.25);
  const svgW = Math.round(px * 0.56);
  const svgH = Math.round(px * 0.72);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#090a10",
          borderRadius: `${radius}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={svgW} height={svgH} viewBox="0 0 30 40" fill="#ffffff">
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
      </div>
    ),
    { width: px, height: px }
  );
}
