import { describe, expect, it } from 'vitest'
import { addDays, addMonths, centralParts, centralToUtc, centralToday, formatCentral, formatClock, startOfWeek } from '../../shared/centralTime.js'

describe('Central Time scheduling helpers', () => {
  it('converts winter (CST, UTC-6) and summer (CDT, UTC-5) wall-clock times to UTC', () => {
    expect(centralToUtc('2026-12-09', '09:00').toISOString()).toBe('2026-12-09T15:00:00.000Z')
    expect(centralToUtc('2026-07-04', '09:00').toISOString()).toBe('2026-07-04T14:00:00.000Z')
    expect(formatCentral('2026-12-09T15:00:00.000Z')).toMatch(/9:00\s?AM CST$/)
    expect(formatCentral('2026-07-04T14:00:00.000Z')).toMatch(/9:00\s?AM CDT$/)
  })

  it('handles both daylight-saving change days', () => {
    // 2026: spring forward Mar 8 (2:00→3:00), fall back Nov 1 (2:00→1:00).
    expect(centralToUtc('2026-03-08', '01:30').toISOString()).toBe('2026-03-08T07:30:00.000Z')
    expect(centralToUtc('2026-03-08', '03:30').toISOString()).toBe('2026-03-08T08:30:00.000Z')
    const skipped = centralToUtc('2026-03-08', '02:30')
    expect(['01:30', '03:30']).toContain(centralParts(skipped).time)
    expect(centralToUtc('2026-11-01', '00:30').toISOString()).toBe('2026-11-01T05:30:00.000Z')
    expect(centralToUtc('2026-11-01', '03:00').toISOString()).toBe('2026-11-01T09:00:00.000Z')
  })

  it('round-trips every half hour of a DST-change week', () => {
    for (const day of ['2026-03-07', '2026-03-09', '2026-10-31', '2026-11-02']) {
      for (let minutes = 0; minutes < 1440; minutes += 30) {
        const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
        expect(centralParts(centralToUtc(day, time))).toMatchObject({ dateKey: day, time })
      }
    }
  })

  it('rejects invalid dates and times', () => {
    for (const [date, time] of [['2026-02-30', '09:00'], ['2026-13-01', '09:00'], ['2026-12-09', '24:00'], ['', '09:00'], ['2026-12-09', '9am']]) {
      expect(centralToUtc(date, time)).toBeNull()
    }
  })

  it('does calendar arithmetic on date keys', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(startOfWeek('2026-12-03')).toBe('2026-11-29')
    expect(centralToday(Date.parse('2026-12-04T04:30:00.000Z'))).toBe('2026-12-03')
    expect(formatClock('00:05')).toBe('12:05 AM')
    expect(formatClock('13:30')).toBe('1:30 PM')
  })
})
