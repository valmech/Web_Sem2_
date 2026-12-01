import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  Booking,
  BookingList,
  Category,
  FitnessMeta,
  Resource,
  ResourceFilters,
  ResourceInput,
  ResourceList,
  Summary,
} from './fitness.models';

const API_URL = 'http://127.0.0.1:4000/api';

@Injectable({ providedIn: 'root' })
export class FitnessApiService {
  private readonly http = inject(HttpClient);

  getMeta() {
    return firstValueFrom(this.http.get<FitnessMeta>(`${API_URL}/meta`));
  }

  async getCategories() {
    return (await firstValueFrom(this.http.get<{ items: Category[] }>(`${API_URL}/categories`))).items;
  }

  async getResources(filters: ResourceFilters = {}) {
    let params = new HttpParams().set('sort', filters.sort ?? 'dateAsc').set('page', String(filters.page ?? 1)).set('pageSize', String(filters.pageSize ?? 100));
    if (filters.categoryId) params = params.set('categoryId', filters.categoryId);
    if (filters.date) params = params.set('dateFrom', filters.date).set('dateTo', filters.date);
    if (filters.minAvailable !== undefined) params = params.set('minAvailable', String(filters.minAvailable));
    if (filters.q) params = params.set('q', filters.q);
    if (filters.minPriceMinor !== undefined) params = params.set('minPriceMinor', String(filters.minPriceMinor));
    if (filters.maxPriceMinor !== undefined) params = params.set('maxPriceMinor', String(filters.maxPriceMinor));
    if (filters.field && filters.value) params = params.set('field', filters.field).set('value', filters.value);
    if (filters.fail) params = params.set('fail', '500');
    if (filters.delayMs) params = params.set('delayMs', String(filters.delayMs));
    return firstValueFrom(this.http.get<ResourceList>(`${API_URL}/resources`, { params }));
  }

  getResource(id: string) {
    return firstValueFrom(this.http.get<Resource>(`${API_URL}/resources/${encodeURIComponent(id)}`));
  }

  async getBookings(customerCode: string) {
    const params = new HttpParams()
      .set('sort', 'createdDesc')
      .set('page', '1')
      .set('pageSize', '50')
      .set('customerCode', customerCode);
    return (await firstValueFrom(this.http.get<BookingList>(`${API_URL}/requests`, { params }))).items;
  }

  getSummary() {
    return firstValueFrom(this.http.get<Summary>(`${API_URL}/summary`));
  }

  createBooking(resourceId: string, quantity: number, customerCode: string, key: string) {
    return firstValueFrom(this.http.post<Booking>(`${API_URL}/requests`, {
      resourceId,
      quantity,
      customerCode,
    }, {
      headers: new HttpHeaders({ 'Idempotency-Key': key }),
    }));
  }

  cancelBooking(id: string) {
    return firstValueFrom(this.http.post<Booking>(`${API_URL}/requests/${encodeURIComponent(id)}/cancel`, {}));
  }

  createResource(resource: ResourceInput) {
    return firstValueFrom(this.http.post<Resource>(`${API_URL}/resources`, resource, {
      headers: new HttpHeaders({ 'X-Demo-Role': 'editor' }),
    }));
  }

  updateResource(id: string, expectedVersion: number, changes: Partial<ResourceInput>) {
    return firstValueFrom(this.http.patch<Resource>(`${API_URL}/resources/${encodeURIComponent(id)}`, {
      expectedVersion,
      ...changes,
    }, { headers: new HttpHeaders({ 'X-Demo-Role': 'editor' }) }));
  }

  archiveResource(id: string) {
    return firstValueFrom(this.http.delete<Resource>(`${API_URL}/resources/${encodeURIComponent(id)}`, {
      headers: new HttpHeaders({ 'X-Demo-Role': 'editor' }),
    }));
  }
}
