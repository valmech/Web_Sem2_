import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ApiError,
  type Category,
  type Resource,
  type ResourceInput,
} from '../shared/api/contract'
import { useArchiveResourceMutation, useCreateResourceMutation, useLazyGetResourceQuery, useLazyGetResourcesQuery, useUpdateResourceMutation } from '../shared/api/fitnessApi'
import { isValidCalendarDate } from '../shared/utils/fitnessRules'

type Props = { categories: Category[]; onChanged: () => Promise<void>; onBack: () => void; onDirtyChange: (dirty: boolean) => void }

const newDraft = (categoryId: string): ResourceInput => ({
  categoryId,
  title: '',
  description: '',
  priceMinor: 0,
  available: 10,
  details: { startsAt: '2026-12-01T09:00:00+02:00', durationMinutes: 60 },
  tags: [],
})

export default function ResourceEditor({ categories, onChanged, onBack, onDirtyChange }: Props) {
  const [requestResources] = useLazyGetResourcesQuery()
  const [requestResource] = useLazyGetResourceQuery()
  const [createResourceRequest] = useCreateResourceMutation()
  const [archiveResourceRequest] = useArchiveResourceMutation()
  const [draft, setDraft] = useState(() => newDraft(categories[0]?.id ?? ''))
  const [price, setPrice] = useState('0')
  const [tags, setTags] = useState('')
  const [createError, setCreateError] = useState('')
  const [createNotice, setCreateNotice] = useState('')
  const [resources, setResources] = useState<Resource[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [selected, setSelected] = useState<Resource | null>(null)
  const [loadError, setLoadError] = useState('')
  const [archiving, setArchiving] = useState(false)
  const [editDirtyA, setEditDirtyA] = useState(false)
  const [editDirtyB, setEditDirtyB] = useState(false)
  const createDirty = draft.title !== '' || draft.description !== '' || price !== '0' || tags !== '' || draft.available !== 10 || draft.details.durationMinutes !== 60 || draft.details.startsAt !== '2026-12-01T09:00:00+02:00'
  const hasUnsavedChanges = createDirty || editDirtyA || editDirtyB

  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warnOnExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warnOnExit)
    return () => window.removeEventListener('beforeunload', warnOnExit)
  }, [hasUnsavedChanges])

  useEffect(() => {
    onDirtyChange(hasUnsavedChanges)
    return () => onDirtyChange(false)
  }, [hasUnsavedChanges, onDirtyChange])

  function handleBack() {
    if (hasUnsavedChanges && !window.confirm('Є незбережені зміни. Вийти без збереження?')) return
    onBack()
  }

  async function reloadCatalog() {
    const result = await requestResources({ minAvailable: 0, pageSize: 100 }).unwrap()
    setResources(result.items)
  }

  useEffect(() => {
    void reloadCatalog().catch((cause: unknown) => setLoadError(message(cause)))
  }, [requestResources])

  useEffect(() => {
    if (!selectedId) { setSelected(null); return }
    let active = true
    void requestResource(selectedId).unwrap().then((resource) => {
      if (active) { setSelected(resource); setLoadError('') }
    }).catch((cause: unknown) => {
      if (active) { setSelected(null); setLoadError(message(cause)) }
    })
    return () => { active = false }
  }, [selectedId, requestResource])

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError('')
    setCreateNotice('')
    const parsedPrice = Number(price.replace(',', '.'))
    const tagList = tags.split(',').map((tag) => tag.trim()).filter(Boolean)
    const fields = validate(draft, parsedPrice, tagList)
    if (Object.keys(fields).length) {
      setCreateError(Object.values(fields).join(' '))
      return
    }
    try {
      const payload = { ...draft, priceMinor: Math.round(parsedPrice * 100), tags: tagList }
      await createResourceRequest(payload).unwrap()
      setCreateNotice('Заняття створено й додано до каталогу.')
      setDraft(newDraft(categories[0]?.id ?? ''))
      setPrice('0')
      setTags('')
      await Promise.all([reloadCatalog(), onChanged()])
    } catch (cause) {
      setCreateError(message(cause))
    }
  }

  async function archiveSelected() {
    if (!selected) return
    setArchiving(true)
    setLoadError('')
    try {
      await archiveResourceRequest(selected.id).unwrap()
      setLoadError('Заняття архівовано.')
      const [fresh] = await Promise.all([requestResource(selected.id).unwrap(), reloadCatalog(), onChanged()])
      setSelected(fresh)
    } catch (cause) {
      setLoadError(message(cause))
      if (isConflict(cause)) {
        await Promise.all([reloadCatalog(), onChanged()])
      }
    } finally {
      setArchiving(false)
    }
  }

  return (
    <section className="editor-section">
      <div className="editor-heading">
        <div><p className="eyebrow"><span className="eyebrow-line" /> ДЕМО РЕЖИМ РЕДАКТОРА</p><h2>Керування заняттями</h2></div>
        <button className="cancel-button" type="button" onClick={handleBack}>Повернутися до розкладу</button>
      </div>
      <p className="demo-warning">Роль редактора — лише демонстрація API, а не справжня авторизація.</p>

      <div className="editor-grid">
        <form className="editor-card" onSubmit={submitCreate}>
          <h3>Нове заняття</h3>
          <label>Вид тренування<select value={draft.categoryId} onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Назва<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
          <label>Опис<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} rows={2} /></label>
          <div className="editor-fields">
            <label>Ціна, грн<input type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
            <label>Вільні місця<input type="number" min="0" max="10000" value={draft.available} onChange={(event) => setDraft({ ...draft, available: Number(event.target.value) })} /></label>
          </div>
          <label>Початок (ISO 8601 з часовим поясом)<input value={draft.details.startsAt} onChange={(event) => setDraft({ ...draft, details: { ...draft.details, startsAt: event.target.value } })} /></label>
          <label>Тривалість, хв<input type="number" min="15" max="180" value={draft.details.durationMinutes} onChange={(event) => setDraft({ ...draft, details: { ...draft.details, durationMinutes: Number(event.target.value) } })} /></label>
          <label>Теги через кому<input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="йога, новачкам" /></label>
          {createError && <p className="message message-error" role="alert">{createError}</p>}
          {createNotice && <p className="message message-success" role="status">{createNotice}</p>}
          <button className="book-button" type="submit">Створити заняття <span>↗</span></button>
        </form>

        <div className="editor-card">
          <h3>Редагування та архівування</h3>
          <label>Заняття<select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">Оберіть заняття</option>{resources.map((resource) => <option key={resource.id} value={resource.id}>{resource.title} · v{resource.version}{resource.isActive ? '' : ' · архів'}</option>)}</select></label>
          {loadError && <p className="message message-error" role="alert">{loadError}</p>}
          {selected && <>
            <p className="editor-detail">Версія {selected.version} · {selected.isActive ? 'активне' : 'архівоване'} · доступно {selected.available}</p>
            <div className="parallel-forms">
              <EditForm key={`${selected.id}-a`} resource={selected} label="Форма A" onDirtyChange={setEditDirtyA} onSaved={async () => { await Promise.all([reloadCatalog(), onChanged()]); setSelected(await requestResource(selected.id).unwrap()) }} />
              <EditForm key={`${selected.id}-b`} resource={selected} label="Форма B" onDirtyChange={setEditDirtyB} onSaved={async () => { await Promise.all([reloadCatalog(), onChanged()]); setSelected(await requestResource(selected.id).unwrap()) }} />
            </div>
            {selected.isActive && <button className="cancel-button archive-button" type="button" disabled={archiving} onClick={() => void archiveSelected()}>{archiving ? 'Архівуємо…' : 'Архівувати заняття'}</button>}
          </>}
        </div>
      </div>
    </section>
  )
}

function EditForm({ resource, label, onSaved, onDirtyChange }: { resource: Resource; label: string; onSaved: () => Promise<void>; onDirtyChange: (dirty: boolean) => void }) {
  const [updateResourceRequest] = useUpdateResourceMutation()
  const [expectedVersion] = useState(resource.version)
  const [title, setTitle] = useState(resource.title)
  const [price, setPrice] = useState((resource.priceMinor / 100).toFixed(2))
  const [duration, setDuration] = useState(String(resource.details.durationMinutes))
  const [startsAt, setStartsAt] = useState(resource.details.startsAt)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!dirty) return
    const warnOnExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warnOnExit)
    return () => {
      window.removeEventListener('beforeunload', warnOnExit)
      onDirtyChange(false)
    }
  }, [dirty, onDirtyChange])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSaved('')
    const durationMinutes = Number(duration)
    const priceUah = Number(price.replace(',', '.'))
    const fields: Record<string, string> = {}
    validate({ ...resource, title, priceMinor: Math.round(priceUah * 100), details: { startsAt, durationMinutes } }, priceUah, resource.tags, fields)
    if (Object.keys(fields).length) { setError(Object.values(fields).join(' ')); return }
    try {
      await updateResourceRequest({ id: resource.id, expectedVersion, changes: { title, priceMinor: Math.round(priceUah * 100), details: { startsAt, durationMinutes } } }).unwrap()
      setSaved('Зміни збережено.')
      setDirty(false)
      onDirtyChange(false)
      await onSaved()
    } catch (cause) {
      setError(message(cause))
    }
  }

  return <form className="mini-edit-form" onSubmit={submit}>
    <strong>{label} · версія {resource.version}</strong>
    <label>Назва<input value={title} onChange={(event) => { setTitle(event.target.value); setDirty(true); onDirtyChange(true) }} /></label>
    <label>Ціна, грн<input type="number" min="0" step="0.01" value={price} onChange={(event) => { setPrice(event.target.value); setDirty(true); onDirtyChange(true) }} /></label>
    <label>Початок<input value={startsAt} onChange={(event) => { setStartsAt(event.target.value); setDirty(true); onDirtyChange(true) }} /></label>
    <label>Тривалість<input type="number" min="15" max="180" value={duration} onChange={(event) => { setDuration(event.target.value); setDirty(true); onDirtyChange(true) }} /></label>
    {error && <p className="message message-error" role="alert">{error}</p>}
    {saved && <p className="message message-success" role="status">{saved}</p>}
    <button className="cancel-button" type="submit">Зберегти зміни</button>
  </form>
}

function validate(draft: ResourceInput, price: number, tags: string[], existing: Record<string, string> = {}) {
  const fields = existing
  if (!draft.categoryId) fields.categoryId = 'Оберіть вид тренування.'
  if (draft.title.trim().length < 2 || draft.title.trim().length > 120) fields.title = 'Назва має містити від 2 до 120 символів.'
  if (!Number.isFinite(price) || price < 0 || price > 1000000) fields.priceMinor = 'Ціна має бути від 0 до 1 000 000 грн.'
  if (!Number.isInteger(draft.available) || draft.available < 0 || draft.available > 10000) fields.available = 'Кількість місць має бути цілим числом від 0 до 10000.'
  if (!isValidStartsAt(draft.details.startsAt)) fields.startsAt = 'Вкажи коректну дату ISO 8601 із часовим поясом.'
  if (!Number.isInteger(draft.details.durationMinutes) || draft.details.durationMinutes < 15 || draft.details.durationMinutes > 180) fields.durationMinutes = 'Тривалість має бути цілим числом від 15 до 180 хвилин.'
  if (draft.description.length > 2000) fields.description = 'Опис може містити до 2000 символів.'
  if (tags.length > 5) fields.tags = 'Можна додати не більше п’яти тегів.'
  if (tags.some((tag) => tag.length < 1 || tag.length > 24)) fields.tags = 'Кожен тег має містити від 1 до 24 символів.'
  if (new Set(tags.map((tag) => tag.toLocaleLowerCase())).size !== tags.length) fields.tags = 'Теги не мають дублюватися.'
  return fields
}

function isValidStartsAt(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/)
  if (!match || !isValidCalendarDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) return false
  if (match[5] !== 'Z' && (Number(match[7]) > 14 || Number(match[8]) > 59 || (Number(match[7]) === 14 && Number(match[8]) !== 0))) return false
  return Number.isFinite(Date.parse(value))
}

function message(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.code === 'VERSION_CONFLICT') return '409: ресурс уже змінили в іншій формі. Перечитай поточну версію та збережи введення вручну.'
    if (cause.fields) return Object.values(cause.fields).join(' ')
    return cause.message
  }
  if (typeof cause === 'object' && cause !== null && 'data' in cause) {
    const body = (cause as { data?: { error?: { code?: string; message?: string; fields?: Record<string, string> } } }).data?.error
    if (body?.code === 'VERSION_CONFLICT') return '409: ресурс уже змінили в іншій формі. Перечитай поточну версію та збережи введення вручну.'
    if (body?.fields) return Object.values(body.fields).join(' ')
    if (body?.message) return body.message
  }
  return 'Не вдалося виконати запит. Спробуй ще раз.'
}

function isConflict(cause: unknown) {
  if (cause instanceof ApiError) return cause.status === 409
  return typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 409
}
