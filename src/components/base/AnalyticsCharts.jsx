import { useId, useState } from 'react'
import './AnalyticsCharts.css'

export const CHART_PALETTE = Object.freeze([
  '#62238c', // clinic purple 700
  '#a6691f', // clinic gold 600
  '#9a3dd9', // clinic purple 500
  '#2b103b', // clinic purple 900
  '#c9963b', // warm gold
  '#7d49a6', // soft plum
  '#8d5718', // deep amber
])

function formatShortDate(isoDate) {
  if (!isoDate) return ''
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)))
}

/**
 * Compact inline SVG sparkline for KPI cards.
 *
 * @param {object} props Sparkline properties.
 * @param {readonly number[]} props.values Numeric series.
 * @param {'purple'|'gold'} [props.tone] Accent color tone.
 * @returns {import('react').JSX.Element|null} An inline SVG sparkline.
 */
export function Sparkline({ values = [], tone = 'purple' }) {
  const gradId = useId()
  if (values.length < 2) return null

  const width = 120
  const height = 34
  const pad = 3
  const max = Math.max(...values, 1)
  const stepX = (width - pad * 2) / (values.length - 1)
  const points = values.map((v, i) => [
    pad + i * stepX,
    height - pad - (v / max) * (height - pad * 2),
  ])
  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L${points[points.length - 1][0].toFixed(1)},${height} L${points[0][0].toFixed(1)},${height} Z`
  const stroke = tone === 'gold' ? 'var(--color-gold-600)' : 'var(--color-purple-700)'

  return (
    <svg className="chart-sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.26" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Responsive dual-series SVG area/line chart displaying Total Views vs Unique
 * Views over time, with interactive hover inspection.
 *
 * @param {object} props Chart properties.
 * @param {readonly {date: string, totalViews: number, uniqueViews: number}[]} props.data Daily series.
 * @param {string} [props.ariaLabel] Accessible chart label.
 * @returns {import('react').JSX.Element} The trend chart.
 */
export function TrendAreaChart({ data = [], ariaLabel = 'Views over time' }) {
  const gradId = useId()
  const [hoverIndex, setHoverIndex] = useState(null)

  if (data.length === 0 || data.every((d) => d.totalViews === 0)) {
    return <p className="chart-empty">No view activity recorded in this time range yet.</p>
  }

  const width = 680
  const height = 220
  const pad = { top: 18, right: 16, bottom: 32, left: 44 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const maxVal = Math.max(...data.map((d) => d.totalViews), 1)
  const yCeiling = maxVal <= 4 ? 4 : Math.ceil(maxVal / 4) * 4
  const yTicks = [0, yCeiling / 2, yCeiling]

  const xFor = (i) => (data.length === 1 ? pad.left + innerW / 2 : pad.left + (i / (data.length - 1)) * innerW)
  const yFor = (val) => pad.top + innerH - (val / yCeiling) * innerH

  const totalPts = data.map((d, i) => [xFor(i), yFor(d.totalViews)])
  const uniquePts = data.map((d, i) => [xFor(i), yFor(d.uniqueViews)])

  const toPath = (pts) => pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const totalLine = toPath(totalPts)
  const uniqueLine = toPath(uniquePts)
  const areaPath = data.length > 1
    ? `${totalLine} L${totalPts[totalPts.length - 1][0].toFixed(1)},${(pad.top + innerH).toFixed(1)} L${totalPts[0][0].toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`
    : ''

  const xLabelIndices = data.length === 1
    ? [0]
    : data.length === 2
      ? [0, 1]
      : [0, Math.floor((data.length - 1) / 2), data.length - 1]

  const active = hoverIndex !== null ? data[hoverIndex] : null

  return (
    <div className="chart-trend" onMouseLeave={() => setHoverIndex(null)}>
      <div className="chart-trend__header">
        <div className="chart-trend__legend" aria-hidden="true">
          <span className="chart-trend__legend-item">
            <span className="chart-trend__swatch chart-trend__swatch--total" />
            Total views
          </span>
          <span className="chart-trend__legend-item">
            <span className="chart-trend__swatch chart-trend__swatch--unique" />
            Unique views
          </span>
        </div>
        <div className="chart-trend__readout" aria-live="polite">
          {active ? (
            <>
              <strong>{formatShortDate(active.date)}</strong>
              <span>{active.totalViews.toLocaleString()} total</span>
              <span>{active.uniqueViews.toLocaleString()} unique</span>
            </>
          ) : (
            <span className="chart-trend__hint">Hover any day to inspect</span>
          )}
        </div>
      </div>

      <svg className="chart-trend__svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-purple-700)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-purple-700)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = yFor(tick)
          return (
            <g key={tick}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} className="chart-trend__grid" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" className="chart-trend__axis-text">
                {Math.round(tick).toLocaleString()}
              </text>
            </g>
          )
        })}

        {areaPath ? <path d={areaPath} fill={`url(#${gradId})`} /> : null}
        {data.length > 1 ? (
          <>
            <path d={totalLine} fill="none" className="chart-trend__line chart-trend__line--total" />
            <path d={uniqueLine} fill="none" className="chart-trend__line chart-trend__line--unique" />
          </>
        ) : null}

        {xLabelIndices.map((idx) => (
          <text key={idx} x={xFor(idx)} y={height - 8} textAnchor="middle" className="chart-trend__axis-text">
            {formatShortDate(data[idx].date)}
          </text>
        ))}

        {hoverIndex !== null ? (
          <line
            x1={xFor(hoverIndex)}
            y1={pad.top}
            x2={xFor(hoverIndex)}
            y2={pad.top + innerH}
            className="chart-trend__crosshair"
          />
        ) : null}

        {data.map((d, i) => {
          const isHovered = hoverIndex === i
          const sliceW = data.length === 1 ? innerW : innerW / (data.length - 1)
          const rectX = Math.max(pad.left, xFor(i) - sliceW / 2)
          return (
            <g key={d.date}>
              {(data.length <= 14 || isHovered) ? (
                <>
                  <circle
                    cx={xFor(i)}
                    cy={yFor(d.totalViews)}
                    r={isHovered ? 5 : 3}
                    className="chart-trend__dot chart-trend__dot--total"
                  />
                  <circle
                    cx={xFor(i)}
                    cy={yFor(d.uniqueViews)}
                    r={isHovered ? 4.5 : 2.5}
                    className="chart-trend__dot chart-trend__dot--unique"
                  />
                </>
              ) : null}
              <rect
                x={rectX}
                y={pad.top}
                width={sliceW}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(i)}
                onFocus={() => setHoverIndex(i)}
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/**
 * Interactive SVG donut chart showing referrer share distribution.
 *
 * @param {object} props Donut chart properties.
 * @param {readonly {label: string, value: number, share: number}[]} props.slices Segments.
 * @param {string} props.centerLabel Center caption.
 * @param {string} props.centerValue Center numeric readout.
 * @param {string|null} [props.activeLabel] Currently highlighted slice label.
 * @param {(label: string|null) => void} [props.onHoverLabel] Hover callback.
 * @returns {import('react').JSX.Element} The donut chart.
 */
export function DonutChart({ slices = [], centerLabel, centerValue, activeLabel = null, onHoverLabel }) {
  const size = 200
  const strokeWidth = 26
  const hoverPadding = 6
  const radius = (size - strokeWidth - hoverPadding * 2) / 2
  const circumference = 2 * Math.PI * radius
  const total = slices.reduce((sum, s) => sum + s.value, 0)

  let accumulated = 0
  const segments = slices.map((slice, index) => {
    const fraction = total > 0 ? slice.value / total : 0
    const length = fraction * circumference
    const offset = -accumulated
    accumulated += length
    return {
      ...slice,
      color: CHART_PALETTE[index % CHART_PALETTE.length],
      dasharray: `${length} ${circumference}`,
      dashoffset: offset,
    }
  })

  const activeSlice = activeLabel ? segments.find((s) => s.label === activeLabel) : null

  return (
    <div className="chart-donut" onMouseLeave={() => onHoverLabel?.(null)}>
      <svg className="chart-donut__svg" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Referrer distribution">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(98, 35, 140, 0.08)"
          strokeWidth={strokeWidth}
        />
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {segments.map((seg) => {
            const isDimmed = activeLabel && activeLabel !== seg.label
            return (
              <circle
                key={seg.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={activeLabel === seg.label ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={seg.dasharray}
                strokeDashoffset={seg.dashoffset}
                className={`chart-donut__segment${isDimmed ? ' chart-donut__segment--dim' : ''}`}
                onMouseEnter={() => onHoverLabel?.(seg.label)}
              />
            )
          })}
        </g>
        <text x={size / 2} y={size / 2 - 4} textAnchor="middle" className="chart-donut__value">
          {activeSlice ? `${activeSlice.share}%` : centerValue}
        </text>
        <text x={size / 2} y={size / 2 + 16} textAnchor="middle" className="chart-donut__label">
          {activeSlice ? activeSlice.label : centerLabel}
        </text>
      </svg>
    </div>
  )
}

/**
 * Horizontal comparative bar chart for comparing top performing posts
 * side-by-side on total views, unique views, and return engagement.
 *
 * @param {object} props Chart properties.
 * @param {readonly object[]} props.posts Top posts sorted by views.
 * @param {string} [props.selectedPostId] Active post filter id.
 * @param {(id: string) => void} props.onSelectPost Click handler to toggle post filter.
 * @returns {import('react').JSX.Element} The post comparison chart.
 */
export function PostComparisonChart({ posts = [], totalBlogViews = 0, selectedPostId = '', onSelectPost }) {
  if (posts.length === 0) {
    return <p className="chart-empty">Publish a post and gather views to compare performance.</p>
  }

  const maxViews = Math.max(...posts.map((p) => p.totalViews), 1)
  const leaderViews = posts[0]?.totalViews ?? 0

  return (
    <div className="chart-compare-wrap">
      <div className="chart-compare__legend">
        <span className="chart-compare__legend-item">
          <span className="chart-compare__swatch chart-compare__swatch--unique" />
          Unique readers
        </span>
        <span className="chart-compare__legend-item">
          <span className="chart-compare__swatch chart-compare__swatch--total" />
          Repeat views (Total)
        </span>
        <span className="chart-compare__scale">
          Bar width relative to #1 post ({leaderViews.toLocaleString()} {leaderViews === 1 ? 'view' : 'views'})
        </span>
      </div>
      <ul className="chart-compare" aria-label="Top posts comparison">
        {posts.map((post, index) => {
          const totalPct = Math.round((post.totalViews / maxViews) * 100)
          const uniquePct = Math.round((post.uniqueViews / maxViews) * 100)
          const trafficShare = totalBlogViews > 0 ? Math.round((post.totalViews / totalBlogViews) * 100) : 0
          const viewsPerReader = post.uniqueViews > 0 ? (post.totalViews / post.uniqueViews).toFixed(1) : null
          const isSelected = String(post.id) === String(selectedPostId)

          return (
            <li key={post.id} className={`chart-compare__item${isSelected ? ' chart-compare__item--selected' : ''}`}>
              <button
                type="button"
                className="chart-compare__button"
                onClick={() => onSelectPost(isSelected ? '' : String(post.id))}
                aria-pressed={isSelected}
              >
                <span className="chart-compare__head">
                  <span className="chart-compare__rank">#{index + 1}</span>
                  <span className="chart-compare__title">{post.title}</span>
                  <span className="chart-compare__stats">
                    <strong>{post.totalViews.toLocaleString()}</strong> {post.totalViews === 1 ? 'view' : 'views'} ({post.uniqueViews.toLocaleString()} unique) · {trafficShare}% of traffic{viewsPerReader ? ` · ${viewsPerReader} views/reader` : ''}
                  </span>
                </span>
                <span className="chart-compare__track" aria-hidden="true">
                  <span className="chart-compare__bar chart-compare__bar--total" style={{ width: `${Math.max(totalPct, post.totalViews > 0 ? 3 : 0)}%` }} />
                  <span className="chart-compare__bar chart-compare__bar--unique" style={{ width: `${Math.max(uniquePct, post.uniqueViews > 0 ? 2 : 0)}%` }} />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
