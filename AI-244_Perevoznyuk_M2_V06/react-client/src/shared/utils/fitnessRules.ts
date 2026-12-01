export function isValidDurationMinutes(value: number) {
  return Number.isInteger(value) && value >= 15 && value <= 180
}

export function isValidStartsAt(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/)
  if (!match || !isValidCalendarDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) return false
  if (match[5] !== 'Z' && (Number(match[7]) > 14 || Number(match[8]) > 59 || (Number(match[7]) === 14 && Number(match[8]) !== 0))) return false
  return Number.isFinite(Date.parse(value))
}

export function isValidCustomerCode(value: string) {
  return /^[A-Za-z0-9_-]{2,40}$/.test(value.trim())
}

export function isValidCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function formatStartTime(value: string, timeZone = 'Europe/Kyiv') {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function formatMoney(priceMinor: number) {
  return new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency: 'UAH',
    maximumFractionDigits: 2,
  }).format(priceMinor / 100)
}

export function formatDate(value: string, timeZone = 'Europe/Kyiv') {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value.slice(0, 10)}T12:00:00.000Z`))
}
