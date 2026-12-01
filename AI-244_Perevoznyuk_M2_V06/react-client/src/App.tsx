import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useBlocker, useLocation, useNavigate, useNavigationType } from 'react-router'
import { useDispatch, useSelector } from 'react-redux'
import {
  ApiError,
  type Booking,
  type Category,
  type FitnessMeta,
  type Resource,
  type Summary,
} from './shared/api/contract'
import {
  useGetCategoriesQuery, useGetMetaQuery, useLazyGetBookingsQuery,
  useLazyGetResourceQuery, useLazyGetResourcesQuery, useLazyGetSummaryQuery,
  useCreateBookingMutation, useCancelBookingMutation,
} from './shared/api/fitnessApi'
import { setCustomerCode, setDemoRole, toggleResourceSelection, type AppDispatch, type RootState } from './shared/state/fitnessStore'
import {
  formatDate,
  formatMoney,
  formatStartTime,
  isValidCalendarDate,
  isValidCustomerCode,
} from './shared/utils/fitnessRules'
import './App.css'

const ResourceEditor = lazy(() => import('./features/ResourceEditor'))
type BookingStep = { resource: Resource; quantity: number } | null
function bookingStep(_state: BookingStep, action: { type: 'review'; resource: Resource; quantity: number } | { type: 'cancel' | 'done' }): BookingStep {
  return action.type === 'review' ? { resource: action.resource, quantity: action.quantity } : null
}

function Studio() {
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const dispatch = useDispatch<AppDispatch>()
  const path = location.pathname
  const demoRole = useSelector((state: RootState) => state.fitnessUi.demoRole)
  const customerCode = useSelector((state: RootState) => state.fitnessUi.customerCode)
  const selectedResourceIds = useSelector((state: RootState) => state.fitnessUi.selectedResourceIds)
  const [bookingStepState, dispatchBookingStep] = useReducer(bookingStep, null)
  const { data: metaData, isError: metaFailed } = useGetMetaQuery()
  const { data: categoryData, isError: categoriesFailed } = useGetCategoriesQuery()
  const [requestResources] = useLazyGetResourcesQuery()
  const [requestBookings] = useLazyGetBookingsQuery()
  const [requestSummary] = useLazyGetSummaryQuery()
  const [requestResource] = useLazyGetResourceQuery()
  const [createBookingRequest] = useCreateBookingMutation()
  const [cancelBookingRequest] = useCancelBookingMutation()
  const [meta, setMeta] = useState<FitnessMeta | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [resources, setResources] = useState<Resource[]>([])
  const [unavailableResources, setUnavailableResources] = useState<Resource[]>([])
  const [resourceDirectory, setResourceDirectory] = useState<Resource[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState('')
  const [participantCount, setParticipantCount] = useState('1')
  const [searchText, setSearchText] = useState('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [durationFilter, setDurationFilter] = useState('')
  const [sort, setSort] = useState<'dateAsc' | 'title' | 'priceAsc' | 'priceDesc'>('dateAsc')
  const [page, setPage] = useState(1)
  const [totalResources, setTotalResources] = useState(0)
  const [delayMs, setDelayMs] = useState('0')
  const [failDemo, setFailDemo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [detail, setDetail] = useState<Resource | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [lastBookingAttempt, setLastBookingAttempt] = useState<{ resourceId: string; quantity: number; customerCode: string; key: string } | null>(null)
  const [editorDirty, setEditorDirty] = useState(false)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => editorDirty && currentLocation.pathname === '/editor' && nextLocation.pathname !== '/editor')
  const searchSequence = useRef(0)

  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  )

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('Є незбережені зміни. Вийти без збереження?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])
  const resourceNames = useMemo(
    () => new Map(resourceDirectory.map((resource) => [resource.id, resource.title])),
    [resourceDirectory],
  )

  const loadResources = useCallback(async (filters: {
    categoryId: string
    date: string
    minAvailable: number
    q?: string
    minPriceMinor?: number
    maxPriceMinor?: number
    field?: string
    value?: string
    sort?: 'dateAsc' | 'title' | 'priceAsc' | 'priceDesc'
    page?: number
    fail?: boolean
    delayMs?: number
  }, requestId?: number) => {
    const [result, allForDay] = await Promise.all([
      requestResources({ ...filters, pageSize: 6 }).unwrap(),
      requestResources({ categoryId: filters.categoryId, date: filters.date, minAvailable: 0 }).unwrap(),
    ])
    if (requestId === undefined || requestId === searchSequence.current) {
      setResources(result.items)
      setUnavailableResources(allForDay.items.filter((resource) => resource.available < filters.minAvailable))
      setTotalResources(result.total)
      setPage(result.page)
    }
  }, [requestResources])

  const refreshAccountData = useCallback(async (code: string) => {
    const [bookingResult, summaryResult] = await Promise.all([requestBookings(code).unwrap(), requestSummary().unwrap()])
    setBookings(bookingResult)
    setSummary(summaryResult)
  }, [requestBookings, requestSummary])

  function navigateTo(nextPath: string) {
    navigate(nextPath)
  }

  const detailId = path.match(/^\/resources\/([^/]+)$/)?.[1]
  useEffect(() => {
    if (!detailId) { setDetail(null); setNotFound(false); return }
    let active = true
    setDetailLoading(true)
    let id: string
    try { id = decodeURIComponent(detailId) }
    catch { setNotFound(true); setDetailLoading(false); return }
    void requestResource(id).unwrap().then((resource) => {
      if (active) { setDetail(resource); setNotFound(false) }
    }).catch(() => {
      if (active) { setDetail(null); setNotFound(true) }
    }).finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [detailId, requestResource])

  useEffect(() => {
    if (!metaData || !categoryData) {
      if (metaFailed || categoriesFailed) { setError('Не вдалося завантажити початкові дані з API.'); setLoading(false) }
      return
    }
    const initialMeta = metaData
    const initialCategories = categoryData
    let active = true

    async function start() {
      try {
        const metaResult = initialMeta
        const categoryItems = initialCategories
        if (!active) return
        setMeta(metaResult)
        setCategories(categoryItems)

        const params = new URLSearchParams(window.location.search)
        const urlCategory = params.get('categoryId')
        const firstCategory = categoryItems.some((category) => category.id === urlCategory)
          ? urlCategory!
          : categoryItems[0]?.id ?? ''
        const urlDate = params.get('dateFrom')
        const seedDate = urlDate && urlDate === params.get('dateTo') && isValidCalendarDate(urlDate)
          ? urlDate
          : metaResult.seedBaseDate.slice(0, 10)
        const urlCount = Number(params.get('minAvailable'))
        const initialCount = Number.isInteger(urlCount) && urlCount >= 1 && urlCount <= 10000 ? urlCount : 1
        const initialSort = ['dateAsc', 'title', 'priceAsc', 'priceDesc'].includes(params.get('sort') ?? '')
          ? params.get('sort') as 'dateAsc' | 'title' | 'priceAsc' | 'priceDesc'
          : 'dateAsc'
        const initialPage = Number(params.get('page'))
        const initialPageNumber = Number.isInteger(initialPage) && initialPage >= 1 && initialPage <= 1000000 ? initialPage : 1
        const initialQuery = params.get('q') ?? ''
        const initialMin = params.get('minPriceMinor')
        const initialMax = params.get('maxPriceMinor')
        const initialDuration = params.get('field') === 'durationMinutes' ? params.get('value') ?? '' : ''
        setCategoryId(firstCategory)
        setDate(seedDate)
        setParticipantCount(String(initialCount))
        setSort(initialSort)
        setPage(initialPageNumber)
        setSearchText(initialQuery)
        setMinPrice(initialMin ? String(Number(initialMin) / 100) : '')
        setMaxPrice(initialMax ? String(Number(initialMax) / 100) : '')
        setDurationFilter(initialDuration)
        const [directoryResult, bookingResult, summaryResult] = await Promise.all([
          requestResources({ minAvailable: 0 }).unwrap(),
          requestBookings('FITNESS-001').unwrap(),
          requestSummary().unwrap(),
        ])
        if (!active) return
        setResourceDirectory(directoryResult.items)
        setBookings(bookingResult)
        setSummary(summaryResult)
        await loadResources({
          categoryId: firstCategory,
          date: seedDate,
          minAvailable: initialCount,
          q: initialQuery,
          minPriceMinor: initialMin ? Number(initialMin) : undefined,
          maxPriceMinor: initialMax ? Number(initialMax) : undefined,
          field: initialDuration ? 'durationMinutes' : undefined,
          value: initialDuration || undefined,
          sort: initialSort,
          page: initialPageNumber,
        })
      } catch (cause) {
        if (active) setError(errorMessage(cause))
      } finally {
        if (active) setLoading(false)
      }
    }

    void start()
    return () => { active = false }
  }, [metaData, categoryData, metaFailed, categoriesFailed, loadResources, requestResources, requestBookings, requestSummary])

  useEffect(() => {
    if (navigationType !== 'POP' || !meta || categories.length === 0) return
    const params = new URLSearchParams(location.search)
    const category = params.get('categoryId')
    const nextCategory = categories.some((item) => item.id === category) ? category! : categories[0].id
    const rawDate = params.get('dateFrom')
    const nextDate = rawDate && rawDate === params.get('dateTo') && isValidCalendarDate(rawDate) ? rawDate : meta.seedBaseDate.slice(0, 10)
    const nextCount = Number(params.get('minAvailable'))
    const nextPage = Number(params.get('page'))
    const nextSort = params.get('sort')
    const nextDuration = params.get('field') === 'durationMinutes' ? params.get('value') ?? '' : ''
    const nextMin = params.get('minPriceMinor')
    const nextMax = params.get('maxPriceMinor')
    const count = Number.isInteger(nextCount) && nextCount >= 1 && nextCount <= 10000 ? nextCount : 1
    const pageNumber = Number.isInteger(nextPage) && nextPage >= 1 ? nextPage : 1
    const sortValue = ['dateAsc', 'title', 'priceAsc', 'priceDesc'].includes(nextSort ?? '') ? nextSort as typeof sort : 'dateAsc'
    setCategoryId(nextCategory)
    setDate(nextDate)
    setParticipantCount(String(count))
    setSearchText(params.get('q') ?? '')
    setMinPrice(nextMin && Number.isFinite(Number(nextMin)) ? String(Number(nextMin) / 100) : '')
    setMaxPrice(nextMax && Number.isFinite(Number(nextMax)) ? String(Number(nextMax) / 100) : '')
    setDurationFilter(nextDuration)
    setSort(sortValue)
    setPage(pageNumber)
    const requestId = ++searchSequence.current
    void loadResources({ categoryId: nextCategory, date: nextDate, minAvailable: count, q: params.get('q') ?? undefined, minPriceMinor: nextMin ? Number(nextMin) : undefined, maxPriceMinor: nextMax ? Number(nextMax) : undefined, field: nextDuration ? 'durationMinutes' : undefined, value: nextDuration || undefined, sort: sortValue, page: pageNumber }, requestId)
      .catch((cause) => { if (requestId === searchSequence.current) setError(errorMessage(cause)) })
  }, [navigationType, location.search, meta, categories, loadResources])

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!categoryId) {
      setError('Оберіть вид тренування.')
      return
    }
    if (!isValidCalendarDate(date)) {
      setError('Введіть коректну дату.')
      return
    }
    const quantity = Number(participantCount)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      setError('Кількість учасників має бути цілим числом від 1 до 10000.')
      return
    }
    const lowerPrice = minPrice === '' ? undefined : Number(minPrice.replace(',', '.'))
    const upperPrice = maxPrice === '' ? undefined : Number(maxPrice.replace(',', '.'))
    if ([lowerPrice, upperPrice].some((value) => value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1000000))) {
      setError('Ціна має бути від 0 до 1 000 000 грн.')
      return
    }
    if (lowerPrice !== undefined && upperPrice !== undefined && lowerPrice > upperPrice) {
      setError('Мінімальна ціна не може перевищувати максимальну.')
      return
    }
    if (searchText.length > 120) {
      setError('Пошук може містити до 120 символів.')
      return
    }
    if (durationFilter && (!/^\d+$/.test(durationFilter) || Number(durationFilter) < 15 || Number(durationFilter) > 180)) {
      setError('Тривалість має бути цілим числом від 15 до 180 хвилин.')
      return
    }

    const requestId = ++searchSequence.current
    const requestedPage = 1
    setSearching(true)
    try {
      await loadResources({
        categoryId,
        date,
        minAvailable: quantity,
        q: searchText.trim() || undefined,
        minPriceMinor: lowerPrice === undefined ? undefined : Math.round(lowerPrice * 100),
        maxPriceMinor: upperPrice === undefined ? undefined : Math.round(upperPrice * 100),
        field: durationFilter ? 'durationMinutes' : undefined,
        value: durationFilter || undefined,
        sort,
        page: requestedPage,
        fail: failDemo,
        delayMs: Math.max(0, Math.min(3000, Number(delayMs) || 0)),
      }, requestId)
      if (requestId === searchSequence.current) updateUrl(requestedPage, quantity, lowerPrice, upperPrice)
    } catch (cause) {
      if (requestId === searchSequence.current) setError(errorMessage(cause))
    } finally {
      if (requestId === searchSequence.current) setSearching(false)
    }
  }

  function updateUrl(currentPage: number, quantity = Number(participantCount), lowerPrice = minPrice ? Number(minPrice.replace(',', '.')) : undefined, upperPrice = maxPrice ? Number(maxPrice.replace(',', '.')) : undefined) {
    const params = new URLSearchParams({ categoryId, dateFrom: date, dateTo: date, minAvailable: String(quantity), sort, page: String(currentPage), pageSize: '6' })
    if (searchText.trim()) params.set('q', searchText.trim())
    if (lowerPrice !== undefined && Number.isFinite(lowerPrice)) params.set('minPriceMinor', String(Math.round(lowerPrice * 100)))
    if (upperPrice !== undefined && Number.isFinite(upperPrice)) params.set('maxPriceMinor', String(Math.round(upperPrice * 100)))
    if (durationFilter) { params.set('field', 'durationMinutes'); params.set('value', durationFilter) }
    navigate({ pathname: location.pathname, search: `?${params.toString()}`, hash: location.hash }, { replace: true })
  }

  function currentSearchFilters(currentPage = page, includeDebug = false) {
    const lowerPrice = minPrice === '' ? undefined : Number(minPrice.replace(',', '.'))
    const upperPrice = maxPrice === '' ? undefined : Number(maxPrice.replace(',', '.'))
    return {
      categoryId,
      date,
      minAvailable: Number(participantCount) || 1,
      q: searchText.trim() || undefined,
      minPriceMinor: lowerPrice === undefined ? undefined : Math.round(lowerPrice * 100),
      maxPriceMinor: upperPrice === undefined ? undefined : Math.round(upperPrice * 100),
      field: durationFilter ? 'durationMinutes' : undefined,
      value: durationFilter || undefined,
      sort,
      page: currentPage,
      fail: includeDebug && failDemo,
      delayMs: includeDebug ? Math.max(0, Math.min(3000, Number(delayMs) || 0)) : undefined,
    } as const
  }

  async function changePage(nextPage: number) {
    const requestId = ++searchSequence.current
    setSearching(true)
    setError('')
    try {
      await loadResources(currentSearchFilters(nextPage, true), requestId)
      if (requestId === searchSequence.current) updateUrl(nextPage)
    } catch (cause) {
      if (requestId === searchSequence.current) setError(errorMessage(cause))
    } finally {
      if (requestId === searchSequence.current) setSearching(false)
    }
  }

  async function handleBooking(resource: Resource) {
    const code = customerCode.trim()
    const quantity = Number(participantCount)
    setError('')
    setNotice('')
    if (!isValidCustomerCode(code)) {
      setError('Код клієнта: 2–40 латинських літер, цифр, дефісів або підкреслень.')
      return
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000 || resource.available < quantity) {
      setError('Перевір кількість учасників і доступні місця. Запис потребує від 1 до 10000 місць.')
      return
    }

    dispatchBookingStep({ type: 'review', resource, quantity })
  }

  async function confirmBooking() {
    const candidate = bookingStepState
    if (!candidate) return
    const { resource, quantity } = candidate
    const code = customerCode.trim()
    setBusyId(resource.id)
    try {
      const attempt = { resourceId: resource.id, quantity, customerCode: code, key: crypto.randomUUID() }
      setLastBookingAttempt(attempt)
      // Ключ створюється для цієї спроби запису і не використовується з іншим запитом.
      await createBookingRequest(attempt).unwrap()
      dispatchBookingStep({ type: 'done' })
      setNotice(`Ви записані на «${resource.title}».`)
      await Promise.all([
        loadResources(currentSearchFilters()),
        refreshAccountData(code),
      ])
    } catch (cause) {
      setError(errorMessage(cause))
      if (isConflict(cause)) {
        await Promise.all([
          loadResources(currentSearchFilters()).catch(() => undefined),
          refreshAccountData(code).catch(() => undefined),
        ])
      }
    } finally {
      setBusyId('')
    }
  }

  async function handleCancel(booking: Booking) {
    setBusyId(booking.id)
    setError('')
    setNotice('')
    try {
      await cancelBookingRequest(booking.id).unwrap()
      setNotice('Запис скасовано. Місце повернулося до доступних.')
      await Promise.all([
        loadResources(currentSearchFilters()),
        refreshAccountData(customerCode.trim()),
      ])
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusyId('')
    }
  }

  async function attemptInsufficientBooking(resource: Resource) {
    const code = customerCode.trim()
    if (!isValidCustomerCode(code)) {
      setError('Код клієнта: 2–40 латинських літер, цифр, дефісів або підкреслень.')
      return
    }
    setBusyId(resource.id)
    setError('')
    setNotice('')
    try {
      await createBookingRequest({ resourceId: resource.id, quantity: Number(participantCount), customerCode: code, key: crypto.randomUUID() }).unwrap()
      setNotice('Запис створено.')
    } catch (cause) {
      setError(errorMessage(cause))
      if (isConflict(cause)) {
        await Promise.all([loadResources(currentSearchFilters()).catch(() => undefined), refreshAccountData(code).catch(() => undefined)])
      }
    } finally {
      setBusyId('')
    }
  }

  async function replayBooking(changedPayload = false) {
    if (!lastBookingAttempt) return
    setBusyId(lastBookingAttempt.resourceId)
    setError('')
    setNotice('')
    try {
      await createBookingRequest({
        ...lastBookingAttempt,
        quantity: changedPayload ? (lastBookingAttempt.quantity > 1 ? lastBookingAttempt.quantity - 1 : 2) : lastBookingAttempt.quantity,
      }).unwrap()
      setNotice('Повторний запит повернув ту саму заявку без нового резервування.')
      await Promise.all([loadResources(currentSearchFilters()), refreshAccountData(lastBookingAttempt.customerCode)])
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusyId('')
    }
  }

  if (loading) {
    return <main className="app-shell"><div className="loading-card">Завантажуємо розклад…</div></main>
  }

  if (path === '/editor') {
    return <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigateTo('/') }}><span className="brand-mark">f</span><span>forma<span className="brand-dot">.</span></span></a>
        <nav aria-label="Головна навігація"><a href="/" onClick={(event) => { event.preventDefault(); navigateTo('/') }}>До розкладу</a></nav>
        <span className="profile-chip">Демо редактор</span>
      </header>
      {demoRole !== 'editor'
        ? <div className="access-denied"><h2>Редактор недоступний</h2><p>Переглядач не може відкрити редактор за прямим URL. Обери демо роль «Редактор» для навчальної перевірки.</p></div>
        : <Suspense fallback={<div className="loading-card">Завантажуємо редактор…</div>}><ResourceEditor categories={categories} onBack={() => navigateTo('/')} onDirtyChange={setEditorDirty} onChanged={() => Promise.all([loadResources(currentSearchFilters()), refreshAccountData(customerCode.trim()), requestResources({ minAvailable: 0, pageSize: 100 }).unwrap().then((result) => setResourceDirectory(result.items))]).then(() => undefined)} /></Suspense>}
    </main>
  }

  if (detailId) {
    if (detailLoading) return <main className="app-shell"><div className="loading-card">Завантажуємо заняття…</div></main>
    if (notFound || !detail) return <main className="app-shell"><div className="access-denied"><h2>Заняття не знайдено</h2><p>Перевір адресу або повернись до розкладу.</p><button className="search-button" onClick={() => navigateTo('/')}>До розкладу</button></div></main>
    return <main className="app-shell">
      <header className="topbar"><a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigateTo('/') }}><span className="brand-mark">f</span><span>forma<span className="brand-dot">.</span></span></a><nav><a href="/" onClick={(event) => { event.preventDefault(); navigateTo('/') }}>До розкладу</a></nav><span className="profile-chip">Деталі заняття</span></header>
      <section className="detail-panel"><p className="eyebrow"><span className="eyebrow-line" /> {categoryNames.get(detail.categoryId) ?? 'Тренування'}</p><h1>{detail.title}</h1><p>{detail.description}</p><div className="detail-grid"><span>Початок <b>{formatStartTime(detail.details.startsAt, meta?.timeZone)}</b></span><span>Тривалість <b>{detail.details.durationMinutes} хв</b></span><span>Вільні місця <b>{detail.available}</b></span><span>Ціна <b>{formatMoney(detail.priceMinor)}</b></span><span>Версія <b>{detail.version}</b></span></div><button className="search-button" onClick={() => navigateTo('/')}>Повернутися до розкладу</button></section>
    </main>
  }

  if (path !== '/') return <main className="app-shell"><div className="access-denied"><h2>Сторінку не знайдено</h2><p>Ця адреса не відповідає жодному заняттю.</p><button className="search-button" onClick={() => navigateTo('/')}>До розкладу</button></div></main>

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Forma, на головну">
          <span className="brand-mark">f</span>
          <span>forma<span className="brand-dot">.</span></span>
        </a>
        <nav aria-label="Головна навігація">
          <a className="nav-active" href="#schedule">Розклад</a>
          <a href="#my-bookings">Мої записи</a>
        </nav>
        <div className="top-actions"><label className="role-control">Демо роль<select aria-label="Демо роль" value={demoRole} onChange={(event) => dispatch(setDemoRole(event.target.value as 'viewer' | 'editor'))}><option value="viewer">Переглядач</option><option value="editor">Редактор</option></select></label>{demoRole === 'editor' && <button className="editor-link" onClick={() => navigateTo('/editor')}>Керування</button>}</div>
      </header>

      <section className="hero" id="home">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> РУХАЙСЯ У СВОЄМУ РИТМІ</p>
          <h1>Час для себе.<br /><em>Час для руху.</em></h1>
          <p className="hero-description">Обирай тренування, знаходь свій баланс і записуйся на заняття в кілька кліків.</p>
          <a className="hero-link" href="#schedule">Обрати заняття <span aria-hidden="true">↓</span></a>
        </div>
        <div className="hero-art" aria-label="Фітнес студія Forma">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-disc"><span>MOVE<br />WITH<br /><b>INTENTION</b></span></div>
          <span className="art-spark">✳</span>
          <span className="art-note">Твій простір<br />для сили й спокою</span>
        </div>
        <span className="hero-index">01 <i /> 03</span>
      </section>

      <section className="stats-strip" aria-label="Статистика студії">
        <div><strong>{summary?.activeResourceCount ?? '—'}</strong><span>занять у розкладі</span></div>
        <div><strong>{summary?.availableUnits ?? '—'}</strong><span>вільних місць</span></div>
        <div><strong>{summary?.activeRequestCount ?? '—'}</strong><span>активних записів</span></div>
        <p>Твій наступний крок<br /><b>починається тут.</b></p>
      </section>

      <section className="schedule-section" id="schedule">
        <div className="section-heading">
          <div><p className="eyebrow"><span className="eyebrow-line" /> ЗНАЙДИ СВОЄ</p><h2>Розклад занять</h2></div>
          <p>Маленький крок сьогодні —<br />велика звичка завтра.</p>
        </div>

        <form className="filters" onSubmit={handleSearch}>
          <label className="filter-control">
            <span>Вид тренування</span>
            <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Оберіть напрям</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="filter-control date-control">
            <span>Дата заняття</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="filter-control availability-control">
            <span>Кількість учасників N</span>
            <input type="number" min="1" max="10000" value={participantCount} onChange={(event) => setParticipantCount(event.target.value)} />
          </label>
          <label className="filter-control"><span>Пошук за назвою</span><input type="search" maxLength={120} value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Наприклад, йога" /></label>
          <label className="filter-control"><span>Ціна від, грн</span><input type="number" min="0" step="0.01" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} /></label>
          <label className="filter-control"><span>Ціна до, грн</span><input type="number" min="0" step="0.01" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} /></label>
          <label className="filter-control"><span>Тривалість</span><select value={durationFilter} onChange={(event) => setDurationFilter(event.target.value)}><option value="">Будь-яка</option><option value="15">15 хв</option><option value="30">30 хв</option><option value="45">45 хв</option><option value="60">60 хв</option><option value="90">90 хв</option><option value="180">180 хв</option></select></label>
          <label className="filter-control"><span>Сортування</span><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="dateAsc">За часом</option><option value="title">За назвою</option><option value="priceAsc">Ціна: зростання</option><option value="priceDesc">Ціна: спадання</option></select></label>
          <button className="search-button" type="submit">
            {searching ? 'Оновити пошук' : 'Знайти заняття'} <span aria-hidden="true">↗</span>
          </button>
        </form>

        <details className="api-demo-controls"><summary>Перевірка затримки, помилок та повтору</summary><label><span>Затримка GET, мс</span><input type="number" min="0" max="3000" step="100" value={delayMs} onChange={(event) => setDelayMs(event.target.value)} /></label><label><input type="checkbox" checked={failDemo} onChange={(event) => setFailDemo(event.target.checked)} /> Попросити API повернути 500</label><button type="button" disabled={!lastBookingAttempt || Boolean(busyId)} onClick={() => void replayBooking()}>Повторити останній запис тим самим ключем</button><button type="button" disabled={!lastBookingAttempt || Boolean(busyId)} onClick={() => void replayBooking(true)}>Перевірити конфлікт payload із тим самим ключем</button></details>

        <div className="rules-note">
          <strong>Дані заняття</strong>
          <span><code>startsAt</code>: ISO 8601 із часовим поясом, наприклад <code>2026-12-01T09:00:00+02:00</code>; без зони або з датою 30 лютого — помилка.</span>
          <span><code>durationMinutes</code>: ціле число від <b>15</b> до <b>180</b>; значення 15 і 180 допустимі, 14 та 181 — ні.</span>
        </div>

        <div className="results-caption">
          <span>{date && isValidCalendarDate(date) ? formatDate(date, meta?.timeZone) : 'Оберіть дату'}</span>
          <span>{totalResources} {totalResources === 1 ? 'заняття' : 'занять'} · сторінка {page} із {Math.max(1, Math.ceil(totalResources / 6))}</span>
        </div>

        {error && <div className="message message-error" role="alert">{error}</div>}
        {notice && <div className="message message-success" role="status">{notice}</div>}

        {resources.length === 0 && error ? (
          <div className="empty-state"><h3>Не вдалося завантажити заняття</h3><p>Перевір API та повтори пошук.</p></div>
        ) : resources.length === 0 ? (
          <div className="empty-state"><span>◌</span><h3>Поки немає занять</h3><p>Спробуй змінити дату або напрям — можливо, там чекає щось твоє.</p></div>
        ) : (
          <div className="class-grid">
            {resources.map((resource, index) => (
              <article className={`class-card card-tone-${index % 3}`} key={resource.id}>
                <div className="class-card-top">
                  <label><input type="checkbox" aria-label={`Обрати ${resource.title}`} checked={selectedResourceIds.includes(resource.id)} onChange={() => dispatch(toggleResourceSelection(resource.id))} /> Обрати</label>
                  <span className="class-category">{categoryNames.get(resource.categoryId) ?? 'Тренування'}</span>
                  <span className="availability">
                    <i /> {resource.available} вільних місць
                  </span>
                </div>
                <div className="class-time">{formatStartTime(resource.details.startsAt, meta?.timeZone)}</div>
                <h3><a className="resource-link" href={`/resources/${resource.id}`} onClick={(event) => { event.preventDefault(); navigateTo(`/resources/${resource.id}`) }}>{resource.title}</a></h3>
                <p className="class-description">{resource.description || 'Тренування для сили, енергії та гарного самопочуття.'}</p>
                <div className="class-meta"><span>◷ {resource.details.durationMinutes} хв</span><span>{formatMoney(resource.priceMinor)}</span></div>
                <button
                  className="book-button"
                  type="button"
                  disabled={!Number.isInteger(Number(participantCount)) || Number(participantCount) < 1 || resource.available < Number(participantCount) || busyId === resource.id}
                  onClick={() => void handleBooking(resource)}
                >
                  {busyId === resource.id ? 'Записуємо…' : resource.available < Number(participantCount) ? 'Недостатньо місць' : `Записати ${participantCount}`}
                  {resource.available >= Number(participantCount) && busyId !== resource.id && <span aria-hidden="true">↗</span>}
                </button>
              </article>
            ))}
          </div>
        )}
        {totalResources > 6 && <div className="pagination"><button type="button" disabled={page <= 1 || searching} onClick={() => void changePage(page - 1)}>← Назад</button><span>{page} / {Math.ceil(totalResources / 6)}</span><button type="button" disabled={page >= Math.ceil(totalResources / 6) || searching} onClick={() => void changePage(page + 1)}>Далі →</button></div>}
        {unavailableResources.length > 0 && (
          <div className="unavailable-list">
            <h3>Заняттям не вистачає місць для {participantCount} учасників</h3>
            <div>{unavailableResources.map((resource) => <span key={resource.id}>{resource.title} · {resource.available} місць · {formatStartTime(resource.details.startsAt, meta?.timeZone)} <button type="button" disabled={busyId === resource.id} onClick={() => void attemptInsufficientBooking(resource)}>Перевірити 409</button></span>)}</div>
          </div>
        )}
      </section>

      <section className="booking-section" id="my-bookings">
        <div className="booking-heading">
          <div><p className="eyebrow"><span className="eyebrow-line" /> ТВОЯ ПРАКТИКА</p><h2>Мої записи</h2></div>
          <label className="customer-field"><span>Код клієнта</span><input value={customerCode} onChange={(event) => dispatch(setCustomerCode(event.target.value))} onBlur={() => { if (isValidCustomerCode(customerCode)) void refreshAccountData(customerCode.trim()).catch((cause) => setError(errorMessage(cause))) }} maxLength={40} /></label>
        </div>
        {bookings.length === 0 ? (
          <div className="booking-empty">Тут з’являться твої записи. Обери заняття з розкладу вище.</div>
        ) : (
          <div className="booking-list">
            {bookings.map((booking) => (
              <article className="booking-row" key={booking.id}>
                <div className="booking-date">{formatDate(booking.createdAt, meta?.timeZone)}</div>
                <div className="booking-info"><strong>{resourceNames.get(booking.resourceId) ?? `Заняття ${booking.resourceId}`}</strong><span>{categoryNames.get(resourceDirectory.find((item) => item.id === booking.resourceId)?.categoryId ?? '') ?? 'Запис на тренування'}</span></div>
                <span className={`booking-status ${booking.status === 'Active' ? 'status-active' : ''}`}>{booking.status === 'Active' ? 'Активний запис' : 'Скасовано'}</span>
                <span className="booking-price">{formatMoney(booking.totalMinor)}</span>
                <button className="cancel-button" type="button" disabled={busyId === booking.id} onClick={() => void handleCancel(booking)}>{busyId === booking.id ? '…' : booking.status === 'Active' ? 'Скасувати' : 'Перевірити повторне скасування'}</button>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="footer"><a className="brand" href="#home"><span className="brand-mark">f</span><span>forma<span className="brand-dot">.</span></span></a><span>Рух — це турбота про себе.</span><span>© Forma Studio</span></footer>
      {bookingStepState && <div className="modal-backdrop"><section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="booking-confirm-title"><h2 id="booking-confirm-title">Підтвердити запис</h2><p>{bookingStepState.resource.title} · {bookingStepState.quantity} учасн. · {formatMoney(bookingStepState.resource.priceMinor * bookingStepState.quantity)}</p><button className="book-button" type="button" disabled={Boolean(busyId)} onClick={() => void confirmBooking()}>Підтвердити</button><button className="cancel-button" type="button" onClick={() => dispatchBookingStep({ type: 'cancel' })}>Повернутися</button></section></div>}
    </main>
  )
}

function errorMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.code === 'INSUFFICIENT_AVAILABILITY') return 'Це місце щойно забронювали. Оновили розклад — обери інше заняття.'
    if (cause.code === 'VALIDATION_ERROR' && cause.fields) return Object.values(cause.fields).join(' ')
    return cause.message
  }
  if (typeof cause === 'object' && cause !== null && 'data' in cause) {
    const body = (cause as { data?: { error?: { code?: string; message?: string; fields?: Record<string, string> } } }).data?.error
    if (body?.code === 'INSUFFICIENT_AVAILABILITY') return 'Це місце щойно забронювали. Оновили розклад — обери інше заняття.'
    if (body?.fields) return Object.values(body.fields).join(' ')
    if (body?.message) return body.message
  }
  return 'Сталася неочікувана помилка. Спробуй ще раз.'
}

function isConflict(cause: unknown) {
  if (cause instanceof ApiError) return cause.status === 409
  return typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 409
}

export default function App() { return <Studio /> }
