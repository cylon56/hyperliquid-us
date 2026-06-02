"use client";

// A clean price line, not a candlestick terminal (plan §7.2). Pure SVG sparkline.
export function PriceLine({ data }: { data: number[] }) {
  if (data.length < 2) {
    return <div className="h-16 w-full rounded-lg bg-bg" />;
  }
  const w = 320;
  const h = 64;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / span) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const up = data[data.length - 1] >= data[0];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-16 w-full" preserveAspectRatio="none">
      <polyline
        points={pts}
        fill="none"
        stroke={up ? "rgb(var(--up))" : "rgb(var(--down))"}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
