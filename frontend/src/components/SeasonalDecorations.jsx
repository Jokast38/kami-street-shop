import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import "./SeasonalDecorations.css";

// Toggled from the admin dashboard (Bannières > Habillage saisonnier). Purely
// decorative and pointer-events: none throughout, so it never blocks clicks on
// the real page underneath it.
const SNOWFLAKE_COUNT = 40;

export default function SeasonalDecorations() {
  const [christmasEnabled, setChristmasEnabled] = useState(false);

  useEffect(() => {
    api.get("/site-theme").then(r => setChristmasEnabled(!!r.data?.christmas_enabled)).catch(() => {});
  }, []);

  if (!christmasEnabled) return null;

  const snowflakes = Array.from({ length: SNOWFLAKE_COUNT }, (_, i) => {
    const left = Math.random() * 100;
    const delay = Math.random() * 10;
    const duration = 8 + Math.random() * 10;
    const size = 6 + Math.random() * 10;
    const drift = -40 + Math.random() * 80;
    return (
      <span
        key={i}
        className="snowflake"
        style={{
          left: `${left}vw`,
          width: `${size}px`,
          height: `${size}px`,
          animationDelay: `${delay}s`,
          animationDuration: `${duration}s`,
          "--drift": `${drift}px`,
        }}
      />
    );
  });

  return (
    <div className="seasonal-decorations" aria-hidden="true" data-testid="christmas-decorations">
      {snowflakes}
    </div>
  );
}
