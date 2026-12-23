import React from "react";
export function Stadium() {
  return (
    <svg
      aria-hidden="true"
      className="ground"
      viewBox="0 0 650 300"
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <linearGradient id="sky" x2="0.8" y2="1">
          <stop stopColor="#18263f" />
          <stop offset=".65" stopColor="#2e5180" />
          <stop offset="1" stopColor="#8faac5" />
        </linearGradient>
        <radialGradient id="light">
          <stop stopColor="#e6fcff" stopOpacity=".84" />
          <stop offset=".35" stopColor="#94d8ff" stopOpacity=".34" />
          <stop offset="1" stopColor="#bcdfff" stopOpacity="0" />
        </radialGradient>
        <pattern id="seats" width="14" height="8" patternUnits="userSpaceOnUse">
          <path stroke="#7794b5" d="M0 0h4m4 4h5" />
          <path stroke="#cae4fd" d="M1 4h2m9-4h1" />
        </pattern>
        <pattern id="bulbs" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="3.2" fill="white" />
        </pattern>
        <g id="lamp">
          <path d="M-4 12l-4 135h16L4 12" fill="#172b47" />
          <path
            d="M-5 25l10 10-10 10 10 10-10 10 10 10-10 10 10 10"
            fill="none"
            stroke="#6184aa"
          />
          <rect x="-36" y="-20" width="72" height="40" rx="3" fill="#99cbed" />
          <rect x="-32" y="-16" width="64" height="32" fill="url(#bulbs)" />
          <ellipse rx="146" ry="105" fill="url(#light)" />
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0h650v300H0z" />
      {Array.from({ length: 35 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 193) % 650}
          cy={(i * 73) % 140}
          r={(i % 2) + 0.4}
          fill="#fff"
          opacity=".35"
        />
      ))}
      <use href="#lamp" transform="translate(324 133) scale(.55) rotate(8)" />
      <use href="#lamp" transform="translate(554 91) rotate(12)" />
      <path d="M554 91L246 281h365z" fill="#bde3ff" opacity=".09" />
      <path d="M0 169Q380 260 650 115V300H0" fill="#12233c" />
      <path d="M0 186Q380 270 650 134V300H0" fill="url(#seats)" opacity=".8" />
      {[0, 34, 63].map((i) => (
        <path
          key={i}
          transform={"translate(0 " + i + ")"}
          d="M0 170Q380 260 650 118"
          stroke={i ? "#365579" : "#92adc6"}
          strokeWidth={i ? 8 : 4}
          fill="none"
        />
      ))}
      <ellipse
        cx="380"
        cy="315"
        rx="313"
        ry="54"
        fill="#386362"
        stroke="#99bb84"
        strokeWidth="3"
      />
    </svg>
  );
}
