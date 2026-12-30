import { useId, useState } from 'react';
import { formatINR } from '../../lib/formatters';

function buildSmoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

/**
 * Interactive SVG Area + Line trend chart adapting automatically to Light & Dark themes.
 */
export function AreaLineChart({
  data = [],
  valueKey = 'paidRevenue',
  secondaryKey = 'paidOrders',
  secondaryLabel = 'orders',
  formatValue = formatINR,
  height = 230,
  strokeColor = '#E51B23',
  fillColor = '#EFAF25',
  emptyText = 'No trend data available yet.',
}) {
  const gradId = useId().replace(/:/g, '');
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border text-xs text-textMuted">
        {emptyText}
      </div>
    );
  }

  const width = 640;
  const padL = 56;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const values = data.map((d) => Number(d[valueKey] || 0));
  const rawMax = Math.max(...values, 0);
  const maxVal = rawMax > 0 ? rawMax * 1.15 : 100;

  const pts = data.map((d, idx) => {
    const x =
      data.length === 1
        ? padL + plotW / 2
        : padL + (idx / (data.length - 1)) * plotW;
    const y = padT + plotH - (Number(d[valueKey] || 0) / maxVal) * plotH;
    return { x, y, item: d, value: Number(d[valueKey] || 0) };
  });

  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${
    padT + plotH
  } Z`;

  const yTicks = [0, 0.5, 1].map((ratio) => ({
    y: padT + plotH - ratio * plotH,
    val: rawMax > 0 ? rawMax * ratio : ratio * 100,
  }));

  const labelStep = Math.max(1, Math.ceil(data.length / 7));
  const activePoint = hoverIdx != null ? pts[hoverIdx] : null;

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Trend analytics chart"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.38" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines + Y labels */}
        {yTicks.map((tk, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={tk.y}
              x2={width - padR}
              y2={tk.y}
              stroke="var(--color-border)"
              strokeDasharray={i === 0 ? undefined : '4 4'}
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={tk.y + 4}
              textAnchor="end"
              fontSize="10"
              fill="var(--color-text-muted)"
            >
              {tk.val >= 1000 ? `${(tk.val / 1000).toFixed(1)}k` : Math.round(tk.val)}
            </text>
          </g>
        ))}

        {/* Area & line */}
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Hover vertical hairline */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padT}
            x2={activePoint.x}
            y2={padT + plotH}
            stroke="var(--color-border-strong)"
            strokeDasharray="3 3"
            strokeWidth="1.2"
          />
        )}

        {/* Data points & X-axis labels */}
        {pts.map((pt, idx) => {
          const isHovered = hoverIdx === idx;
          return (
            <g key={pt.item.date || idx}>
              {(idx % labelStep === 0 || idx === pts.length - 1) && (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--color-text-muted)"
                >
                  {pt.item.label || pt.item.date}
                </text>
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 5.5 : 3.2}
                fill={isHovered ? strokeColor : 'var(--color-surface-1)'}
                stroke={strokeColor}
                strokeWidth="2"
              />
              {/* Invisible wide hit zone for effortless hovering */}
              <rect
                x={pt.x - Math.max(10, plotW / Math.max(2, pts.length * 2))}
                y={padT}
                width={Math.max(20, plotW / Math.max(1, pts.length))}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>

      {activePoint && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-lg border border-borderStrong bg-surface1 px-3 py-1.5 text-xs shadow-lg"
          style={{
            left: `${Math.min(78, Math.max(10, (activePoint.x / width) * 100))}%`,
          }}
        >
          <p className="font-mono text-[10px] font-semibold text-textMuted">
            {activePoint.item.date}
          </p>
          <p className="font-bold text-textPrimary tabular-nums">
            {formatValue(activePoint.value)}
          </p>
          {secondaryKey && activePoint.item[secondaryKey] != null && (
            <p className="text-[11px] text-textSecondary tabular-nums">
              {activePoint.item[secondaryKey]} {secondaryLabel}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Interactive SVG Donut Chart with center metric & live hover highlighting.
 */
export function DonutChart({
  segments = [],
  centerLabel = 'Total',
  size = 168,
  emptyText = 'No breakdown data available.',
}) {
  const [activeKey, setActiveKey] = useState(null);
  const total = segments.reduce((s, seg) => s + Number(seg.value || 0), 0);

  if (total === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border text-xs text-textMuted">
        {emptyText}
      </div>
    );
  }

  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;

  const activeSeg = segments.find((s) => s.key === activeKey) || null;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90 w-full h-full" role="img" aria-label={centerLabel}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--color-surface-3)"
            strokeWidth={strokeWidth}
          />
          {segments.map((seg) => {
            const val = Number(seg.value || 0);
            const dash = (val / total) * circumference;
            const gap = circumference - dash;
            const currentOffset = offsetAcc;
            offsetAcc += dash;
            const isActive = activeKey === seg.key;
            return (
              <circle
                key={seg.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${dash} ${gap}`}
                strokeDashoffset={-currentOffset}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setActiveKey(seg.key)}
                onMouseLeave={() => setActiveKey(null)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-xl font-bold text-textPrimary tabular-nums">
            {activeSeg ? activeSeg.value : total}
          </span>
          <span className="max-w-[90px] truncate text-[10px] font-medium uppercase tracking-wider text-textMuted">
            {activeSeg ? activeSeg.label : centerLabel}
          </span>
        </div>
      </div>

      <ul className="w-full flex-1 space-y-2 text-xs">
        {segments.map((seg) => {
          const pct = Math.round((Number(seg.value || 0) / total) * 100);
          const isActive = activeKey === seg.key;
          return (
            <li
              key={seg.key}
              onMouseEnter={() => setActiveKey(seg.key)}
              onMouseLeave={() => setActiveKey(null)}
              className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors ${
                isActive ? 'bg-surface2' : 'hover:bg-surface2/60'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate font-medium text-textPrimary">{seg.label}</span>
              </span>
              <span className="ml-2 shrink-0 font-semibold tabular-nums text-textSecondary">
                {seg.value}{' '}
                <span className="text-[11px] font-normal text-textMuted">({pct}%)</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const TONE_FILL = {
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
};

/**
 * Clean proportional horizontal bar chart for top SKUs, stock levels, and team queues.
 */
export function HorizontalBarChart({
  items = [],
  valueKey = 'value',
  formatValue = (v) => String(v),
  subLabel = null,
  emptyText = 'No chart items available.',
}) {
  if (!items || items.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-border text-xs text-textMuted">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(...items.map((it) => Number(it[valueKey] || 0)), 1);

  return (
    <div className="space-y-3">
      {items.map((it, idx) => {
        const val = Number(it[valueKey] || 0);
        const pct = Math.min(100, Math.max(val > 0 ? 4 : 0, (val / maxVal) * 100));
        const barClass = TONE_FILL[it.tone] || 'bg-accent';
        return (
          <div key={it.key || idx} className="space-y-1 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate font-medium text-textPrimary">{it.label}</span>
              <span className="shrink-0 font-semibold tabular-nums text-textSecondary">
                {formatValue(val, it)}
                {subLabel ? (
                  <span className="ml-1.5 text-[11px] font-normal text-textMuted">
                    ({subLabel(it)})
                  </span>
                ) : null}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface2">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
