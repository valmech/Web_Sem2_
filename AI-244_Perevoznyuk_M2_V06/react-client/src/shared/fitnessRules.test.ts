import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBooking } from './api/contract'
import { isValidCalendarDate, isValidCustomerCode, isValidDurationMinutes, isValidStartsAt } from './utils/fitnessRules'

afterEach(() => vi.unstubAllGlobals())

describe('правила запису на заняття', () => {
  it('дозволяє тривалість заняття на обох межах 15 і 180 хвилин', () => {
    expect(isValidDurationMinutes(15)).toBe(true)
    expect(isValidDurationMinutes(180)).toBe(true)
  })

  it('відхиляє тривалість поза межами та дробове значення', () => {
    expect([14, 181, 60.5].every(isValidDurationMinutes)).toBe(false)
  })

  it('приймає ISO дату початку лише з валідним календарним днем і часовою зоною', () => {
    expect(isValidStartsAt('2026-12-04T09:30:00+02:00')).toBe(true)
    expect(isValidStartsAt('2026-12-04T07:30:00Z')).toBe(true)
    expect(isValidStartsAt('2026-02-30T09:30:00+02:00')).toBe(false)
    expect(isValidStartsAt('2026-12-04T09:30:00')).toBe(false)
  })

  it('перевіряє календарну дату й код клієнта за правилами API', () => {
    expect(isValidCalendarDate('2024-02-29')).toBe(true)
    expect(isValidCalendarDate('2025-02-29')).toBe(false)
    expect(isValidCustomerCode(' FITNESS-001 ')).toBe(true)
    expect(isValidCustomerCode('x')).toBe(false)
  })

  it('надсилає створення запису з тим самим Idempotency-Key і payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'req-1' }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    await createBooking('res-18', 2, 'FITNESS-001', 'attempt-abc')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/requests')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('attempt-abc')
    expect(JSON.parse(String(init.body))).toEqual({ resourceId: 'res-18', quantity: 2, customerCode: 'FITNESS-001' })
  })

  it('зберігає код 409 та бізнес-код помилки API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'INSUFFICIENT_AVAILABILITY', message: 'Недостатньо місць' } }), { status: 409 })))

    await expect(createBooking('res-18', 20, 'FITNESS-001', 'attempt-409'))
      .rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_AVAILABILITY' })
  })
})
