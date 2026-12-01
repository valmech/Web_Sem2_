import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { FitnessApiService } from './fitness-api.service';
import { ResourceEditorComponent } from './resource-editor.component';
import type { Booking, Category, FitnessMeta, Resource, ResourceFilters, Summary } from './fitness.models';

@Component({
  imports: [FormsModule, RouterLink, ResourceEditorComponent],
  selector: 'app-studio-page',
  templateUrl: './app.html',
})
export class StudioPageComponent implements OnInit {
  private readonly api = inject(FitnessApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private searchSequence = 0;
  private lastBookingAttempt: { resourceId: string; quantity: number; customerCode: string; key: string } | null = null;

  readonly meta = signal<FitnessMeta | null>(null);
  readonly categories = signal<Category[]>([]);
  readonly resources = signal<Resource[]>([]);
  readonly unavailableResources = signal<Resource[]>([]);
  readonly resourceDirectory = signal<Resource[]>([]);
  readonly detail = signal<Resource | null>(null);
  readonly bookings = signal<Booking[]>([]);
  readonly summary = signal<Summary | null>(null);
  readonly loading = signal(true);
  readonly searching = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly notice = signal('');
  readonly path = signal(typeof window === 'undefined' ? '/' : window.location.pathname);
  readonly demoRole = signal<'viewer' | 'editor'>('viewer');
  readonly editorDirty = signal(false);
  readonly detailLoading = signal(false);
  readonly notFound = signal(false);
  readonly totalResources = signal(0);
  readonly page = signal(1);

  categoryId = '';
  date = '';
  participantCount = '1';
  searchText = '';
  minPrice = '';
  maxPrice = '';
  durationFilter = '';
  sort: ResourceFilters['sort'] = 'dateAsc';
  delayMs = '0';
  failDemo = false;
  customerCode = 'FITNESS-001';

  async ngOnInit() {
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.path.set(this.router.url.split('?')[0].split('#')[0] || '/');
      this.restoreFilters(new URLSearchParams(Object.entries(this.router.parseUrl(this.router.url).queryParams).map(([key, value]) => [key, String(value)])));
      void this.openCurrentPath();
      if (this.path() === '/') void this.loadSchedule(this.currentFilters()).catch((cause) => this.error.set(this.errorMessage(cause)));
    });
    try {
      const [meta, categories] = await Promise.all([this.api.getMeta(), this.api.getCategories()]);
      this.meta.set(meta);
      this.categories.set(categories);
      this.path.set(this.router.url.split('?')[0].split('#')[0] || '/');
      this.restoreFilters(new URLSearchParams(Object.entries(this.router.parseUrl(this.router.url).queryParams).map(([key, value]) => [key, String(value)])));
      const [directory, bookings, summary] = await Promise.all([
        this.api.getResources({ minAvailable: 0, pageSize: 100 }),
        this.api.getBookings(this.customerCode),
        this.api.getSummary(),
      ]);
      this.resourceDirectory.set(directory.items);
      this.bookings.set(bookings);
      this.summary.set(summary);
      await this.openCurrentPath();
      if (this.path() === '/') await this.loadSchedule(this.currentFilters());
    } catch (cause) {
      this.error.set(this.errorMessage(cause));
    } finally {
      this.loading.set(false);
    }
  }

  navigateTo(nextPath: string) { void this.router.navigateByUrl(nextPath); }

  canDeactivate() {
    return !this.path().startsWith('/editor') || !this.editorDirty() || window.confirm('Є незбережені зміни. Вийти без збереження?');
  }

  async openCurrentPath() {
    this.detail.set(null);
    this.notFound.set(false);
    const match = this.path().match(/^\/resources\/([^/]+)$/);
    if (match) {
      this.detailLoading.set(true);
      try { this.detail.set(await this.api.getResource(decodeURIComponent(match[1]))); }
      catch { this.notFound.set(true); }
      finally { this.detailLoading.set(false); }
    } else if (this.path() !== '/' && this.path() !== '/editor') {
      this.notFound.set(true);
    }
  }

  roleChanged(value: string) {
    this.demoRole.set(value === 'editor' ? 'editor' : 'viewer');
  }

  async search() {
    this.error.set('');
    this.notice.set('');
    const filtersError = this.validateFilters();
    if (filtersError) { this.error.set(filtersError); return; }
    const requestId = ++this.searchSequence;
    this.searching.set(true);
    try {
      await this.loadSchedule(this.currentFilters(1, true), requestId);
      if (requestId === this.searchSequence) this.writeUrl(1);
    } catch (cause) {
      if (requestId === this.searchSequence) this.error.set(this.errorMessage(cause));
    } finally {
      if (requestId === this.searchSequence) this.searching.set(false);
    }
  }

  async changePage(nextPage: number) {
    const requestId = ++this.searchSequence;
    this.searching.set(true);
    this.error.set('');
    try {
      await this.loadSchedule(this.currentFilters(nextPage, true), requestId);
      if (requestId === this.searchSequence) this.writeUrl(nextPage);
    } catch (cause) {
      if (requestId === this.searchSequence) this.error.set(this.errorMessage(cause));
    } finally {
      if (requestId === this.searchSequence) this.searching.set(false);
    }
  }

  async book(resource: Resource) {
    const code = this.customerCode.trim();
    const quantity = Number(this.participantCount);
    this.error.set('');
    this.notice.set('');
    if (!this.isValidCustomerCode(code)) { this.error.set('Код клієнта: 2–40 латинських літер, цифр, дефісів або підкреслень.'); return; }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000 || resource.available < quantity) {
      this.error.set('Перевір кількість учасників і доступні місця. Запис потребує від 1 до 10000 місць.');
      return;
    }
    this.busyId.set(resource.id);
    const attempt = { resourceId: resource.id, quantity, customerCode: code, key: crypto.randomUUID() };
    this.lastBookingAttempt = attempt;
    try {
      await this.api.createBooking(attempt.resourceId, attempt.quantity, attempt.customerCode, attempt.key);
      this.notice.set(`Ви записані на «${resource.title}».`);
      await this.refreshAfterMutation(code);
    } catch (cause) {
      this.error.set(this.errorMessage(cause));
      if (cause instanceof HttpErrorResponse && cause.status === 409) await this.refreshAfterMutation(code).catch(() => undefined);
    } finally { this.busyId.set(''); }
  }

  async attemptInsufficientBooking(resource: Resource) {
    const code = this.customerCode.trim();
    this.busyId.set(resource.id);
    this.error.set('');
    try {
      await this.api.createBooking(resource.id, Number(this.participantCount), code, crypto.randomUUID());
      this.notice.set('Запис створено.');
    } catch (cause) {
      this.error.set(this.errorMessage(cause));
      if (cause instanceof HttpErrorResponse && cause.status === 409) await this.refreshAfterMutation(code).catch(() => undefined);
    } finally { this.busyId.set(''); }
  }

  async replayBooking(changedPayload = false) {
    const attempt = this.lastBookingAttempt;
    if (!attempt) return;
    this.busyId.set(attempt.resourceId);
    this.error.set('');
    try {
      const quantity = changedPayload ? (attempt.quantity > 1 ? attempt.quantity - 1 : 2) : attempt.quantity;
      await this.api.createBooking(attempt.resourceId, quantity, attempt.customerCode, attempt.key);
      this.notice.set('Повтор повернув ту саму заявку без нового резервування.');
      await this.refreshAfterMutation(attempt.customerCode);
    } catch (cause) { this.error.set(this.errorMessage(cause)); }
    finally { this.busyId.set(''); }
  }

  async cancel(booking: Booking) {
    this.busyId.set(booking.id);
    this.error.set('');
    this.notice.set('');
    try {
      await this.api.cancelBooking(booking.id);
      this.notice.set('Запис скасовано. Повторне скасування не поверне місце вдруге.');
      await this.refreshAfterMutation(this.customerCode.trim());
    } catch (cause) { this.error.set(this.errorMessage(cause)); }
    finally { this.busyId.set(''); }
  }

  async reloadBookings() {
    const code = this.customerCode.trim();
    if (!this.isValidCustomerCode(code)) return;
    try { this.bookings.set(await this.api.getBookings(code)); this.error.set(''); }
    catch (cause) { this.error.set(this.errorMessage(cause)); }
  }

  async refreshAfterMutation(code = this.customerCode.trim()) {
    const [directory, bookings, summary] = await Promise.all([
      this.api.getResources({ minAvailable: 0, pageSize: 100 }),
      this.api.getBookings(code),
      this.api.getSummary(),
    ]);
    this.resourceDirectory.set(directory.items);
    this.bookings.set(bookings);
    this.summary.set(summary);
    await this.loadSchedule(this.currentFilters());
  }

  categoryName(id: string) { return this.categories().find((category) => category.id === id)?.name ?? 'Тренування'; }
  resourceName(id: string) { return this.resourceDirectory().find((resource) => resource.id === id)?.title ?? `Заняття ${id}`; }
  bookingCategory(id: string) { const resource = this.resourceDirectory().find((item) => item.id === id); return resource ? this.categoryName(resource.categoryId) : 'Запис на тренування'; }

  formatTime(value: string) {
    return new Intl.DateTimeFormat('uk-UA', { timeZone: this.meta()?.timeZone ?? 'UTC', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
  }

  formatDate(value: string) {
    const day = value.slice(0, 10);
    return new Intl.DateTimeFormat('uk-UA', { timeZone: this.meta()?.timeZone ?? 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${day}T12:00:00.000Z`));
  }

  formatMoney(priceMinor: number) { return new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' }).format(priceMinor / 100); }
  participantQuantity() { return Number(this.participantCount); }
  isWholeQuantity() { return Number.isInteger(this.participantQuantity()) && this.participantQuantity() >= 1 && this.participantQuantity() <= 10000; }
  pageCount() { return Math.max(1, Math.ceil(this.totalResources() / 6)); }
  hasPreviousBooking() { return this.lastBookingAttempt !== null; }

  private async loadSchedule(filters: ResourceFilters, requestId?: number) {
    const [result, allForDay] = await Promise.all([
      this.api.getResources({ ...filters, pageSize: 6 }),
      this.api.getResources({ categoryId: filters.categoryId, date: filters.date, minAvailable: 0 }),
    ]);
    if (requestId === undefined || requestId === this.searchSequence) {
      this.resources.set(result.items);
      this.unavailableResources.set(allForDay.items.filter((resource) => resource.available < (filters.minAvailable ?? 1)));
      this.totalResources.set(result.total);
      this.page.set(result.page);
    }
  }

  private currentFilters(page = this.page(), debug = false): ResourceFilters {
    const min = this.minPrice === '' ? undefined : Number(this.minPrice.replace(',', '.'));
    const max = this.maxPrice === '' ? undefined : Number(this.maxPrice.replace(',', '.'));
    return {
      categoryId: this.categoryId,
      date: this.date,
      minAvailable: Number(this.participantCount) || 1,
      q: this.searchText.trim() || undefined,
      minPriceMinor: min === undefined ? undefined : Math.round(min * 100),
      maxPriceMinor: max === undefined ? undefined : Math.round(max * 100),
      field: this.durationFilter ? 'durationMinutes' : undefined,
      value: this.durationFilter || undefined,
      sort: this.sort,
      page,
      fail: debug && this.failDemo,
      delayMs: debug ? Math.max(0, Math.min(3000, Number(this.delayMs) || 0)) : undefined,
    };
  }

  private writeUrl(page: number) {
    const params = new URLSearchParams({ categoryId: this.categoryId, dateFrom: this.date, dateTo: this.date, minAvailable: this.participantCount, sort: this.sort ?? 'dateAsc', page: String(page), pageSize: '6' });
    if (this.searchText.trim()) params.set('q', this.searchText.trim());
    if (this.minPrice !== '') params.set('minPriceMinor', String(Math.round(Number(this.minPrice.replace(',', '.')) * 100)));
    if (this.maxPrice !== '') params.set('maxPriceMinor', String(Math.round(Number(this.maxPrice.replace(',', '.')) * 100)));
    if (this.durationFilter) { params.set('field', 'durationMinutes'); params.set('value', this.durationFilter); }
    void this.router.navigateByUrl(`${this.path()}?${params.toString()}`, { replaceUrl: true });
  }

  private restoreFilters(params: URLSearchParams) {
    const availableCategory = params.get('categoryId');
    this.categoryId = this.categories().some((category) => category.id === availableCategory) ? availableCategory! : this.categories()[0]?.id ?? '';
    const from = params.get('dateFrom');
    this.date = from && from === params.get('dateTo') && this.isValidDate(from) ? from : this.meta()?.seedBaseDate.slice(0, 10) ?? '';
    const quantity = Number(params.get('minAvailable'));
    this.participantCount = Number.isInteger(quantity) && quantity >= 1 && quantity <= 10000 ? String(quantity) : '1';
    this.searchText = params.get('q') ?? '';
    const min = params.get('minPriceMinor');
    const max = params.get('maxPriceMinor');
    this.minPrice = min && Number.isFinite(Number(min)) ? String(Number(min) / 100) : '';
    this.maxPrice = max && Number.isFinite(Number(max)) ? String(Number(max) / 100) : '';
    this.durationFilter = params.get('field') === 'durationMinutes' ? params.get('value') ?? '' : '';
    const order = params.get('sort');
    this.sort = ['dateAsc', 'title', 'priceAsc', 'priceDesc'].includes(order ?? '') ? order as ResourceFilters['sort'] : 'dateAsc';
    const page = Number(params.get('page'));
    this.page.set(Number.isInteger(page) && page > 0 && page <= 1000000 ? page : 1);
  }

  private validateFilters() {
    if (!this.categoryId) return 'Оберіть вид тренування.';
    if (!this.isValidDate(this.date)) return 'Введіть коректну дату.';
    if (!this.isWholeQuantity()) return 'Кількість учасників має бути цілим числом від 1 до 10000.';
    const min = this.minPrice === '' ? undefined : Number(this.minPrice.replace(',', '.'));
    const max = this.maxPrice === '' ? undefined : Number(this.maxPrice.replace(',', '.'));
    if ([min, max].some((value) => value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1000000))) return 'Ціна має бути від 0 до 1 000 000 грн.';
    if (min !== undefined && max !== undefined && min > max) return 'Мінімальна ціна не може перевищувати максимальну.';
    if (this.searchText.length > 120) return 'Пошук може містити до 120 символів.';
    if (this.durationFilter && (!/^\d+$/.test(this.durationFilter) || Number(this.durationFilter) < 15 || Number(this.durationFilter) > 180)) return 'Тривалість має бути цілим числом від 15 до 180 хвилин.';
    return '';
  }

  private isValidDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  private isValidCustomerCode(value: string) { return /^[A-Za-z0-9_-]{2,40}$/.test(value); }

  private errorMessage(cause: unknown) {
    if (cause instanceof HttpErrorResponse) {
      const apiError = cause.error?.error;
      if (apiError?.code === 'INSUFFICIENT_AVAILABILITY') return 'Недостатньо вільних місць. Залишок не змінився.';
      if (apiError?.code === 'IDEMPOTENCY_CONFLICT') return '409: цей ключ уже використано з іншим payload.';
      if (apiError?.fields) return Object.values(apiError.fields).join(' ');
      if (cause.status === 0) return 'Не вдалося з’єднатися з API. Перевір, чи запущений сервер.';
      return apiError?.message ?? 'Сталася помилка під час запиту.';
    }
    return 'Сталася неочікувана помилка. Спробуй ще раз.';
  }
}
