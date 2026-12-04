import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Calendar from '../components/base/Calendar.jsx'

function renderCalendar(props) {
  const handlers = { onSelectSlot: vi.fn(), onSelectEvent: vi.fn(), onNavigate: vi.fn(), onViewChange: vi.fn() }
  render(<Calendar view="month" anchor="2026-12-15" today="2026-12-03" events={[]} {...handlers} {...props} />)
  return handlers
}

describe('Calendar', () => {
  it('titles month, week (within a month, across months, across years), and day views', () => {
    const cases = [
      ['month', '2026-12-15', 'December 2026'],
      ['week', '2027-01-14', 'Jan 10 – 16, 2027'],
      ['week', '2026-12-01', 'Nov 29 – Dec 5, 2026'],
      ['week', '2026-12-30', 'Dec 27, 2026 – Jan 2, 2027'],
      ['day', '2026-12-09', 'Wednesday, December 9, 2026'],
    ]
    for (const [view, anchor, title] of cases) {
      const { unmount } = render(<Calendar view={view} anchor={anchor} today="2026-12-03" events={[]} onSelectSlot={() => {}} onNavigate={() => {}} onViewChange={() => {}} />)
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(title)
      unmount()
    }
  })

  it('navigates, switches views, selects days and slots, and opens events', () => {
    const handlers = renderCalendar({
      events: [
        { id: 1, dateKey: '2026-12-09', time: '09:00', title: 'Flu shots', tone: 'scheduled' },
        { id: 2, dateKey: '2026-12-09', time: '13:30', title: 'Allergies', tone: 'published' },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(handlers.onNavigate).toHaveBeenLastCalledWith('2027-01-15')
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(handlers.onNavigate).toHaveBeenLastCalledWith('2026-12-03')
    fireEvent.click(screen.getByRole('button', { name: 'Week' }))
    expect(handlers.onViewChange).toHaveBeenLastCalledWith('week')

    fireEvent.click(screen.getByRole('button', { name: /^Wednesday, December 9, 2026, 2 publications/ }))
    expect(handlers.onSelectSlot).toHaveBeenLastCalledWith({ dateKey: '2026-12-09' })

    const chip = screen.getByRole('button', { name: 'Flu shots, 9:00 AM' })
    expect(chip).toHaveTextContent('9a')
    fireEvent.click(chip)
    expect(handlers.onSelectEvent).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }))
    expect(handlers.onSelectSlot).toHaveBeenCalledTimes(1)
  })

  it('shows half-hour slots in week view and reports the chosen time', () => {
    const handlers = renderCalendar({ view: 'week', anchor: '2026-12-09', selected: { dateKey: '2026-12-09', time: '14:30' } })
    const head = screen.getAllByRole('button', { name: /Choose this day/ })
    expect(head).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', { name: 'Thursday, December 10, 2:30 PM. Choose this time.' }))
    expect(handlers.onSelectSlot).toHaveBeenLastCalledWith({ dateKey: '2026-12-10', time: '14:30' })
    expect(document.querySelector('.calendar__slot--selected')).not.toBeNull()
    expect(within(document.querySelector('.calendar__grid-body')).getAllByRole('button', { name: /Choose this time/ })).toHaveLength(48 * 7)
  })
})
