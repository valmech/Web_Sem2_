import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormsModule, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FitnessApiService } from './fitness-api.service';
import { ResourceEditFormComponent } from './resource-edit-form.component';
import type { Category, Resource, ResourceInput } from './fitness.models';

@Component({
  selector: 'app-resource-editor',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, ResourceEditFormComponent],
  templateUrl: './resource-editor.component.html',
})
export class ResourceEditorComponent implements OnInit, OnDestroy {
  private readonly api = inject(FitnessApiService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  readonly categories = input.required<Category[]>();
  readonly changed = output<void>();
  readonly back = output<void>();
  readonly dirtyChange = output<boolean>();
  readonly resources = signal<Resource[]>([]);
  readonly selected = signal<Resource | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly dirty = signal(false);
  readonly creating = signal(false);
  private createDirty = false;
  private childDirtyA = false;
  private childDirtyB = false;

  readonly createForm = this.fb.group({
    categoryId: ['', Validators.required],
    title: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    description: ['', Validators.maxLength(2000)],
    price: ['0', [Validators.required, Validators.min(0), Validators.max(1000000)]],
    available: ['10', [Validators.required, Validators.pattern(/^\d+$/), Validators.min(0), Validators.max(10000)]],
    startsAt: ['2026-12-01T09:00:00+02:00', [Validators.required, startsAtValidator]],
    duration: ['60', [Validators.required, Validators.pattern(/^\d+$/), Validators.min(15), Validators.max(180)]],
    tags: this.fb.array([this.fb.control('')]),
  });

  get tagControls() { return this.createForm.controls.tags.controls; }
  addTag() { if (this.tagControls.length < 5) this.createForm.controls.tags.push(this.fb.control('')); }
  removeTag(index: number) { if (this.tagControls.length > 1) this.createForm.controls.tags.removeAt(index); }

  async ngOnInit() {
    this.createForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.setDirty());
    await this.reload();
  }
  ngOnDestroy() { this.dirtyChange.emit(false); }

  @HostListener('window:beforeunload', ['$event'])
  warnOnExit(event: BeforeUnloadEvent) {
    if (!this.dirty()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  async reload() {
    try {
      const result = await this.api.getResources({ minAvailable: 0, pageSize: 100 });
      this.resources.set(result.items);
      if (!this.createForm.controls.categoryId.value) this.createForm.controls.categoryId.setValue(this.categories()[0]?.id ?? '', { emitEvent: false });
    } catch (cause) { this.error.set(errorMessage(cause)); }
  }

  async selectResource(id: string) {
    if (!id) { this.selected.set(null); return; }
    try { this.selected.set(await this.api.getResource(id)); this.error.set(''); }
    catch (cause) { this.error.set(errorMessage(cause)); this.selected.set(null); }
  }

  async create() {
    this.error.set('');
    this.notice.set('');
    if (this.createForm.invalid) { this.createForm.markAllAsTouched(); this.error.set('Перевір обов’язкові поля та допустимі значення.'); return; }
    const value = this.createForm.getRawValue();
    const price = Number(String(value.price).replace(',', '.'));
    const tags = value.tags.map((tag) => tag.trim()).filter(Boolean);
    const errors = validate({
      categoryId: value.categoryId,
      title: value.title,
      description: value.description,
      priceMinor: Math.round(price * 100),
      available: Number(value.available),
      details: { startsAt: value.startsAt, durationMinutes: Number(value.duration) },
      tags,
    }, price);
    if (errors.length) { this.error.set(errors.join(' ')); return; }

    this.creating.set(true);
    try {
      const payload: ResourceInput = {
        categoryId: value.categoryId,
        title: value.title.trim(),
        description: value.description.trim(),
        priceMinor: Math.round(price * 100),
        available: Number(value.available),
        details: { startsAt: value.startsAt, durationMinutes: Number(value.duration) },
        tags,
      };
      await this.api.createResource(payload);
      this.notice.set('Заняття створено й додано до каталогу.');
      this.createForm.reset({ categoryId: this.categories()[0]?.id ?? '', title: '', description: '', price: '0', available: '10', startsAt: '2026-12-01T09:00:00+02:00', duration: '60', tags: [''] });
      this.createDirty = false;
      this.updateDirty();
      await this.reload();
      this.changed.emit();
    } catch (cause) { this.error.set(errorMessage(cause)); }
    finally { this.creating.set(false); }
  }

  async archive() {
    const resource = this.selected();
    if (!resource) return;
    try {
      await this.api.archiveResource(resource.id);
      this.notice.set('Заняття архівовано.');
      await this.selectResource(resource.id);
      await this.reload();
      this.changed.emit();
    } catch (cause) {
      this.error.set(errorMessage(cause));
      if (cause instanceof HttpErrorResponse && cause.status === 409) this.changed.emit();
    }
  }

  async refreshSelected() {
    const current = this.selected();
    if (!current) return;
    try {
      this.selected.set(await this.api.getResource(current.id));
      await this.reload();
      this.changed.emit();
    } catch (cause) { this.error.set(errorMessage(cause)); }
  }

  setDirty() { this.createDirty = this.createForm.dirty; this.updateDirty(); }

  setChildDirtyA(value: boolean) { this.childDirtyA = value; this.updateDirty(); }
  setChildDirtyB(value: boolean) { this.childDirtyB = value; this.updateDirty(); }

  requestBack() {
    if (this.dirty() && !window.confirm('Є незбережені зміни. Вийти без збереження?')) return;
    this.back.emit();
  }

  private updateDirty() {
    const value = this.createDirty || this.childDirtyA || this.childDirtyB;
    this.dirty.set(value);
    this.dirtyChange.emit(value);
  }
}

function validate(resource: ResourceInput, priceUah: number) {
  const errors: string[] = [];
  if (!resource.categoryId) errors.push('Оберіть категорію.');
  if (resource.title.trim().length < 2 || resource.title.trim().length > 120) errors.push('Назва має містити 2–120 символів.');
  if (!Number.isFinite(priceUah) || priceUah < 0 || priceUah > 1000000) errors.push('Ціна має бути від 0 до 1 000 000 грн.');
  if (!Number.isInteger(resource.available) || resource.available < 0 || resource.available > 10000) errors.push('Кількість місць має бути цілим числом від 0 до 10000.');
  if (!validStartsAt(resource.details.startsAt)) errors.push('Вкажи коректну дату ISO 8601 із часовим поясом.');
  if (!Number.isInteger(resource.details.durationMinutes) || resource.details.durationMinutes < 15 || resource.details.durationMinutes > 180) errors.push('Тривалість має бути цілим числом від 15 до 180 хвилин.');
  if (resource.description.length > 2000) errors.push('Опис може містити до 2000 символів.');
  if (resource.tags.length > 5) errors.push('Можна додати не більше п’яти тегів.');
  if (resource.tags.some((tag) => tag.length < 1 || tag.length > 24)) errors.push('Кожен тег має містити від 1 до 24 символів.');
  if (new Set(resource.tags.map((tag) => tag.toLocaleLowerCase())).size !== resource.tags.length) errors.push('Теги не мають дублюватися.');
  return errors;
}

function startsAtValidator(control: AbstractControl): ValidationErrors | null {
  return validStartsAt(String(control.value ?? '')) ? null : { invalidStartsAt: true };
}

function validStartsAt(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/);
  if (!match || !validDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) return false;
  if (match[5] !== 'Z' && (Number(match[7]) > 14 || Number(match[8]) > 59 || (Number(match[7]) === 14 && Number(match[8]) !== 0))) return false;
  return Number.isFinite(Date.parse(value));
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function errorMessage(cause: unknown) {
  if (cause instanceof HttpErrorResponse) {
    const apiError = cause.error?.error;
    if (apiError?.code === 'VERSION_CONFLICT') return '409: ресурс змінили в іншій формі. Введення збережено — узгодь конфлікт із поточною версією.';
    if (apiError?.fields) return Object.values(apiError.fields).join(' ');
    if (cause.status === 0) return 'Не вдалося з’єднатися з API.';
    return apiError?.message ?? 'Сталася помилка запиту.';
  }
  return 'Не вдалося виконати запит.';
}
