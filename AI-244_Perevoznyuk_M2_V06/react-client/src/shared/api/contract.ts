export type Category = {
  id: string
  name: string
}

export type FitnessDetails = {
  startsAt: string
  durationMinutes: number
}

export type Resource = {
  id: string
  categoryId: string
  title: string
  description: string
  priceMinor: number
  available: number
  isActive: boolean
  version: number
  tags: string[]
  details: FitnessDetails
}

export type Booking = {
  id: string
  resourceId: string
  quantity: number
  status: 'Active' | 'Cancelled'
  unitPriceMinor: number
  totalMinor: number
  customerCode: string
  createdAt: string
}

export type FitnessMeta = {
  variant: number
  title: string
  labels: { category: string; resource: string; request: string }
  unit: string
  fields: Array<{ name: string; type: string; description: string; min?: number; max?: number }>
  dateField: string | null
  seedBaseDate: string
  timeZone: string
}

export type Summary = {
  resourceCount: number
  activeResourceCount: number
  availableUnits: number
  activeRequestCount: number
  cancelledRequestCount: number
  reservedUnits: number
  activeAmountMinor: number
}

export type ResourceList = {
  items: Resource[]
  total: number
  page: number
  pageSize: number
}

export type ResourceFilters = {
  categoryId?: string
  date?: string
  minAvailable?: number
  q?: string
  minPriceMinor?: number
  maxPriceMinor?: number
  field?: string
  value?: string
  sort?: 'title' | 'priceAsc' | 'priceDesc' | 'dateAsc'
  page?: number
  pageSize?: number
  fail?: boolean
  delayMs?: number
}

export type ResourceInput = {
  categoryId: string
  title: string
  description: string
  priceMinor: number
  available: number
  details: FitnessDetails
  tags: string[]
}

export type BookingList = {
  items: Booking[]
  total: number
  page: number
  pageSize: number
}

type ApiErrorBody = {
  error?: {
    code?: string
    message?: string
    fields?: Record<string, string>
  }
}

export class ApiError extends Error {
  status: number
  code?: string
  fields?: Record<string, string>

  constructor(status: number, message: string, code?: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:4000/api').replace(/\/$/, '')

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${API_URL}${path}`, init)
  } catch {
    throw new ApiError(0, 'Не вдалося з’єднатися з API. Перевірте, чи запущений сервер.')
  }

  const body = (await response.json().catch(() => ({}))) as ApiErrorBody & T
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body.error?.message ?? 'Сталася помилка під час запиту.',
      body.error?.code,
      body.error?.fields,
    )
  }

  return body as T
}

export function getMeta() {
  return request<FitnessMeta>('/meta')
}

export function getCategories() {
  return request<{ items: Category[] }>('/categories')
}

export function getResources(filters: ResourceFilters = {}) {
  const query = new URLSearchParams({ sort: filters.sort ?? 'dateAsc', page: String(filters.page ?? 1), pageSize: String(filters.pageSize ?? 100) })
  if (filters.categoryId) query.set('categoryId', filters.categoryId)
  if (filters.date) {
    query.set('dateFrom', filters.date)
    query.set('dateTo', filters.date)
  }
  if (filters.minAvailable !== undefined) query.set('minAvailable', String(filters.minAvailable))
  if (filters.q) query.set('q', filters.q)
  if (filters.minPriceMinor !== undefined) query.set('minPriceMinor', String(filters.minPriceMinor))
  if (filters.maxPriceMinor !== undefined) query.set('maxPriceMinor', String(filters.maxPriceMinor))
  if (filters.field && filters.value) {
    query.set('field', filters.field)
    query.set('value', filters.value)
  }
  if (filters.fail) query.set('fail', '500')
  if (filters.delayMs) query.set('delayMs', String(filters.delayMs))
  return request<ResourceList>(`/resources?${query.toString()}`)
}

export function getResource(id: string) {
  return request<Resource>(`/resources/${encodeURIComponent(id)}`)
}

export function getBookings(customerCode: string) {
  const query = new URLSearchParams({ sort: 'createdDesc', page: '1', pageSize: '50', customerCode })
  return request<BookingList>(`/requests?${query.toString()}`)
}

export function getSummary() {
  return request<Summary>('/summary')
}

export function createBooking(resourceId: string, quantity: number, customerCode: string, key: string) {
  return request<Booking>('/requests', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify({ resourceId, quantity, customerCode }),
  })
}

export function cancelBooking(id: string) {
  return request<Booking>(`/requests/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
}

export function createResource(resource: ResourceInput) {
  return request<Resource>('/resources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Demo-Role': 'editor' },
    body: JSON.stringify(resource),
  })
}

export function updateResource(id: string, expectedVersion: number, changes: Partial<ResourceInput>) {
  return request<Resource>(`/resources/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-Demo-Role': 'editor' },
    body: JSON.stringify({ expectedVersion, ...changes }),
  })
}

export function archiveResource(id: string) {
  return request<Resource>(`/resources/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'X-Demo-Role': 'editor' },
  })
}
