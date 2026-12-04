import { useEffect, useRef, useState } from 'react'
import { addDays, addMonths, calendarRange, formatClock, formatDateKey, startOfWeek } from '../../../shared/centralTime.js'
import './Calendar.css'

const VIEWS = Object.freeze([
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
])
const WEEKDAY_LABELS = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
const SLOT_MINUTES = 30
const SLOTS = Array.from({ length: (24 * 60) / SLOT_MINUTES }, (_, index) => {
  const minutes = index * SLOT_MINUTES
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})
const MONTH_CHIP_LIMIT = 3
const CHIP_GAP = 3

function slotOf(time) {
  const [hour, minute] = time.split(':').map(Number)
  return SLOTS[Math.floor((hour * 60 + minute) / SLOT_MINUTES)]
}

function titleFor(view, anchor) {
  if (view === 'month') return formatDateKey(anchor, { month: 'long', year: 'numeric' })
  if (view === 'day') return formatDateKey(anchor)
  const first = startOfWeek(anchor)
  const last = addDays(first, 6)
  const month = (key) => formatDateKey(key, { month: 'short' })
  const day = (key) => Number(key.slice(8))
  const year = (key) => key.slice(0, 4)
  if (year(first) !== year(last)) return `${month(first)} ${day(first)}, ${year(first)} – ${month(last)} ${day(last)}, ${year(last)}`
  if (month(first) !== month(last)) return `${month(first)} ${day(first)} – ${month(last)} ${day(last)}, ${year(last)}`
  return `${month(first)} ${day(first)} – ${day(last)}, ${year(last)}`
}

function compactClock(time) {
  const [hour, minute] = time.split(':').map(Number)
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}${hour < 12 ? 'a' : 'p'}`
}

function EventChip({ event, onSelectEvent, compact = false }) {
  return (
    <button
      type="button"
      className={`calendar__event calendar__event--${event.tone}${event.selected ? ' calendar__event--selected' : ''}`}
      aria-pressed={event.selected ? true : undefined}
      aria-label={event.ariaLabel ?? `${event.title}, ${formatClock(event.time)}`}
      title={event.ariaLabel ?? event.title}
      onClick={(clickEvent) => {
        clickEvent.stopPropagation()
        onSelectEvent?.(event)
      }}
    >
      <span className="calendar__event-time">{compact ? compactClock(event.time) : formatClock(event.time)}</span>
      <span className="calendar__event-title">{event.title}</span>
    </button>
  )
}

/**
 * A month, week, and day calendar for scheduling. Dates are "YYYY-MM-DD"
 * keys and times "HH:MM" in the owner's time zone; the owner supplies events
 * and controls the view and date. Clicking a day (month view) or a half-hour
 * slot (week and day views) reports it through onSelectSlot, and clicking an
 * event reports it through onSelectEvent, like a standard calendar.
 *
 * @param {object} props The calendar properties.
 * @param {'month'|'week'|'day'} props.view The current view.
 * @param {string} props.anchor The date key the view is built around.
 * @param {string} props.today Today's date key.
 * @param {{dateKey: string, time?: string}|null} [props.selected] The highlighted day and slot.
 * @param {readonly {id: string|number, dateKey: string, time: string, title: string, tone: 'scheduled'|'published'|'hidden'|'preview', ariaLabel?: string, selected?: boolean}[]} props.events The events.
 * @param {(slot: {dateKey: string, time?: string}) => void} props.onSelectSlot Called when a day or slot is chosen.
 * @param {(event: object) => void} [props.onSelectEvent] Called when an event is chosen.
 * @param {(anchor: string) => void} props.onNavigate Called with a new anchor date key.
 * @param {(view: 'month'|'week'|'day') => void} props.onViewChange Called with a new view.
 * @param {string} [props.zoneLabel] A note on the time zone, shown beside the title.
 * @param {boolean} [props.fill] Fill the owner's height: month rows share it evenly (showing as many
 *   events per day as fit) and the week/day grid scrolls within it.
 * @returns {import('react').JSX.Element} The calendar.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function Calendar({ view, anchor, today, selected, events, onSelectSlot, onSelectEvent, onNavigate, onViewChange, zoneLabel, fill = false }) {
  const bodyRef = useRef(null)
  const monthRef = useRef(null)
  const [chipLimit, setChipLimit] = useState(MONTH_CHIP_LIMIT)

  // In fill mode, show as many event chips per day as the row height allows.
  useEffect(() => {
    const grid = monthRef.current
    if (!fill || view !== 'month' || !grid || typeof ResizeObserver === 'undefined') {
      setChipLimit(MONTH_CHIP_LIMIT)
      return undefined
    }
    // Measured from the rendered day cell, so it matches the real chip size.
    const measure = () => {
      const day = grid.querySelector('.calendar__day')
      const events = day?.querySelector('.calendar__day-events')
      if (!day || !events) return
      const chipHeight = grid.querySelector('.calendar__event')?.offsetHeight || 23
      const room = day.clientHeight - events.offsetTop - 4
      if (room > 0) setChipLimit(Math.max(1, Math.floor((room + CHIP_GAP) / (chipHeight + CHIP_GAP))))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [fill, view])
  const byDay = new Map()
  for (const event of [...events].sort((a, b) => a.time.localeCompare(b.time))) {
    if (!byDay.has(event.dateKey)) byDay.set(event.dateKey, [])
    byDay.get(event.dateKey).push(event)
  }

  // Week and day views open scrolled to the selected time, or 7:00 AM. That happens only
  // when the view opens: picking a time or moving between weeks never scrolls the grid,
  // so the person keeps their place.
  const scrollTarget = view === 'month' ? null : (selected?.time ? slotOf(selected.time) : '07:00')
  const openingTargetRef = useRef(scrollTarget)
  useEffect(() => {
    openingTargetRef.current = scrollTarget
  }, [scrollTarget])
  useEffect(() => {
    const target = openingTargetRef.current
    if (view === 'month' || !target || !bodyRef.current) return
    const row = bodyRef.current.querySelector(`[data-slot="${target}"]`)
    if (row) bodyRef.current.scrollTop = Math.max(0, row.offsetTop - 8)
  }, [view])

  const step = (direction) => {
    if (view === 'month') onNavigate(addMonths(anchor, direction))
    else onNavigate(addDays(anchor, direction * (view === 'week' ? 7 : 1)))
  }

  const toolbar = (
    <div className="calendar__toolbar">
      <div className="calendar__nav">
        <button type="button" className="calendar__button" onClick={() => onNavigate(today)}>Today</button>
        <button type="button" className="calendar__button calendar__button--icon" aria-label={`Previous ${view}`} onClick={() => step(-1)}>‹</button>
        <button type="button" className="calendar__button calendar__button--icon" aria-label={`Next ${view}`} onClick={() => step(1)}>›</button>
      </div>
      <h2 className="calendar__title" aria-live="polite">
        {titleFor(view, anchor)}
        {zoneLabel ? <span className="calendar__zone">{zoneLabel}</span> : null}
      </h2>
      <div className="calendar__views" role="group" aria-label="Calendar view">
        {VIEWS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`calendar__button${view === option.value ? ' calendar__button--active' : ''}`}
            aria-pressed={view === option.value}
            onClick={() => onViewChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )

  if (view === 'month') {
    const { first } = calendarRange('month', anchor)
    const month = anchor.slice(0, 7)
    const days = Array.from({ length: 42 }, (_, index) => addDays(first, index))

    return (
      <div className={`calendar calendar--month${fill ? ' calendar--fill' : ''}`}>
        {toolbar}
        <div className="calendar__weekdays" aria-hidden="true">
          {WEEKDAY_LABELS.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div ref={monthRef} className="calendar__month">
          {days.map((dateKey) => {
            const dayEvents = byDay.get(dateKey) ?? []
            const extra = dayEvents.length - chipLimit
            const classes = [
              'calendar__day',
              dateKey.slice(0, 7) !== month ? 'calendar__day--outside' : '',
              dateKey === today ? 'calendar__day--today' : '',
              dateKey === selected?.dateKey ? 'calendar__day--selected' : '',
              dateKey < today ? 'calendar__day--past' : '',
            ].filter(Boolean).join(' ')
            return (
              <div key={dateKey} className={classes}>
                <button
                  type="button"
                  className="calendar__day-button"
                  aria-label={`${formatDateKey(dateKey)}${dayEvents.length ? `, ${dayEvents.length} ${dayEvents.length === 1 ? 'publication' : 'publications'}` : ''}. Choose this day.`}
                  aria-pressed={dateKey === selected?.dateKey}
                  onClick={() => onSelectSlot({ dateKey })}
                >
                  <span className="calendar__day-number">{Number(dateKey.slice(8))}</span>
                </button>
                <div className="calendar__day-events">
                  {dayEvents.slice(0, extra > 0 ? Math.max(0, chipLimit - 1) : chipLimit).map((event) => (
                    <EventChip key={event.id} event={event} onSelectEvent={onSelectEvent} compact />
                  ))}
                  {extra > 0 ? (
                    <button
                      type="button"
                      className="calendar__more"
                      onClick={() => {
                        onNavigate(dateKey)
                        onViewChange('day')
                      }}
                    >
                      +{extra + 1} more
                    </button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const columns = view === 'day' ? [anchor] : Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(anchor), index))

  return (
    <div className={`calendar calendar--${view}${fill ? ' calendar--fill' : ''}`}>
      {toolbar}
      <div className="calendar__grid-head" data-columns={columns.length}>
        <span className="calendar__gutter" aria-hidden="true" />
        {columns.map((dateKey) => (
          <button
            key={dateKey}
            type="button"
            className={`calendar__column-head${dateKey === today ? ' calendar__column-head--today' : ''}${dateKey === selected?.dateKey ? ' calendar__column-head--selected' : ''}`}
            aria-label={`${formatDateKey(dateKey)}. Choose this day.`}
            onClick={() => onSelectSlot({ dateKey })}
          >
            <span className="calendar__column-weekday">{formatDateKey(dateKey, { weekday: 'short' })}</span>
            <span className="calendar__column-date">{Number(dateKey.slice(8))}</span>
          </button>
        ))}
      </div>
      <div ref={bodyRef} className="calendar__grid-body" data-columns={columns.length}>
        {SLOTS.map((slot) => (
          <div key={slot} className={`calendar__row${slot.endsWith(':00') ? ' calendar__row--hour' : ''}`} data-slot={slot}>
            <span className="calendar__gutter">{slot.endsWith(':00') ? formatClock(slot) : ''}</span>
            {columns.map((dateKey) => {
              const slotEvents = (byDay.get(dateKey) ?? []).filter((event) => slotOf(event.time) === slot)
              const isSelected = dateKey === selected?.dateKey && selected?.time && slotOf(selected.time) === slot
              return (
                <div
                  key={dateKey}
                  className={`calendar__slot${isSelected ? ' calendar__slot--selected' : ''}${dateKey === today ? ' calendar__slot--today' : ''}`}
                >
                  <button
                    type="button"
                    className="calendar__slot-button"
                    aria-label={`${formatDateKey(dateKey, { weekday: 'long', month: 'long', day: 'numeric' })}, ${formatClock(slot)}. Choose this time.`}
                    onClick={() => onSelectSlot({ dateKey, time: slot })}
                  />
                  {slotEvents.map((event) => <EventChip key={event.id} event={event} onSelectEvent={onSelectEvent} />)}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export default Calendar
