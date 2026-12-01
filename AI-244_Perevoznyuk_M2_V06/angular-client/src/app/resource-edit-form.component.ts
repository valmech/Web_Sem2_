import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnChanges, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { FitnessApiService } from './fitness-api.service';
import type { Resource } from './fitness.models';

@Component({
  selector: 'app-resource-edit-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <form class="mini-edit-form" [formGroup]="editForm" (ngSubmit)="save()">
      <strong>{{ label() }} · версія {{ resource().version }}</strong>
      <label>Назва<input formControlName="title" (input)="markDirty()"></label>
      <label>Ціна, грн<input formControlName="price" type="number" min="0" step="0.01" (input)="markDirty()"></label>
      <label>Початок<input formControlName="startsAt" (input)="markDirty()"></label>
      <label>Тривалість<input formControlName="duration" type="number" min="15" max="180" (input)="markDirty()"></label>
      @if (error()) { <p class="message message-error" role="alert">{{ error() }}</p> }
      @if (saved()) { <p class="message message-success" role="status">{{ saved() }}</p> }
      <button class="cancel-button" type="submit">Зберегти зміни</button>
    </form>
  `,
})
export class ResourceEditFormComponent implements OnChanges {
  private readonly api = inject(FitnessApiService);
  private readonly fb = inject(NonNullableFormBuilder);
  readonly resource = input.required<Resource>();
  readonly label = input.required<string>();
  readonly changed = output<void>();
  readonly dirtyChange = output<boolean>();
  readonly error = signal('');
  readonly saved = signal('');
  private expectedVersion = 0;
  private initialResourceId = '';
  readonly editForm = this.fb.group({
    title: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    price: ['0', [Validators.required, Validators.min(0), Validators.max(1000000)]],
    startsAt: ['', [Validators.required, startsAtValidator]],
    duration: ['', [Validators.required, Validators.pattern(/^\d+$/), Validators.min(15), Validators.max(180)]],
  });
  dirty = false;

  ngOnChanges() {
    const resource = this.resource();
    if (resource.id !== this.initialResourceId) {
      this.initialResourceId = resource.id;
      this.expectedVersion = resource.version;
      this.editForm.setValue({ title: resource.title, price: (resource.priceMinor / 100).toFixed(2), startsAt: resource.details.startsAt, duration: String(resource.details.durationMinutes) }, { emitEvent: false });
      this.editForm.markAsPristine();
      this.dirty = false;
      this.dirtyChange.emit(false);
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  warnOnExit(event: BeforeUnloadEvent) {
    if (!this.dirty) return;
    event.preventDefault();
    event.returnValue = '';
  }

  markDirty() { this.dirty = true; this.dirtyChange.emit(true); }

  async save() {
    this.error.set('');
    this.saved.set('');
    if (this.editForm.invalid) { this.editForm.markAllAsTouched(); this.error.set('Перевір поля форми та допустимі значення.'); return; }
    const value = this.editForm.getRawValue();
    const durationMinutes = Number(value.duration);
    const priceUah = Number(value.price.replace(',', '.'));
    if (value.title.trim().length < 2 || value.title.trim().length > 120) { this.error.set('Назва має містити від 2 до 120 символів.'); return; }
    if (!Number.isFinite(priceUah) || priceUah < 0 || priceUah > 1000000) { this.error.set('Ціна має бути від 0 до 1 000 000 грн.'); return; }
    if (!validStartsAt(value.startsAt)) { this.error.set('Вкажи коректну дату ISO 8601 із часовим поясом.'); return; }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 180) { this.error.set('Тривалість має бути цілим числом від 15 до 180 хвилин.'); return; }
    try {
      await this.api.updateResource(this.resource().id, this.expectedVersion, { title: value.title, priceMinor: Math.round(priceUah * 100), details: { startsAt: value.startsAt, durationMinutes } });
      this.saved.set('Зміни збережено.');
      this.dirty = false;
      this.editForm.markAsPristine();
      this.dirtyChange.emit(false);
      this.changed.emit();
    } catch (cause) { this.error.set(errorMessage(cause)); }
  }
}

function validStartsAt(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/);
  if (!match || !validDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) return false;
  if (match[5] !== 'Z' && (Number(match[7]) > 14 || Number(match[8]) > 59 || (Number(match[7]) === 14 && Number(match[8]) !== 0))) return false;
  return Number.isFinite(Date.parse(value));
}

function startsAtValidator(control: { value: unknown }) {
  return validStartsAt(String(control.value ?? '')) ? null : { invalidStartsAt: true };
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
