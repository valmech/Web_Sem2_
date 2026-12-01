import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FitnessApiService } from './fitness-api.service';

describe('FitnessApiService', () => {
  let api: FitnessApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [FitnessApiService, provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(FitnessApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('перетворює предметний фільтр на узгоджені параметри URL', async () => {
    const result = api.getResources({ categoryId: 'cat-03', date: '2026-12-04', minAvailable: 2, field: 'durationMinutes', value: '60' });
    const req = http.expectOne((request) => request.url === 'http://127.0.0.1:4000/api/resources');
    expect(req.request.params.get('categoryId')).toBe('cat-03');
    expect(req.request.params.get('dateFrom')).toBe('2026-12-04');
    expect(req.request.params.get('dateTo')).toBe('2026-12-04');
    expect(req.request.params.get('minAvailable')).toBe('2');
    expect(req.request.params.get('field')).toBe('durationMinutes');
    req.flush({ items: [], total: 0, page: 1, pageSize: 100 });
    await expect(result).resolves.toMatchObject({ total: 0 });
  });

  it('надсилає Idempotency-Key разом із payload запису', async () => {
    const result = api.createBooking('res-18', 2, 'FITNESS-001', 'same-attempt-key');
    const req = http.expectOne('http://127.0.0.1:4000/api/requests');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBe('same-attempt-key');
    expect(req.request.body).toEqual({ resourceId: 'res-18', quantity: 2, customerCode: 'FITNESS-001' });
    req.flush({ id: 'req-1', resourceId: 'res-18', quantity: 2, status: 'Active' });
    await expect(result).resolves.toMatchObject({ id: 'req-1' });
  });

  it('передає очікувану версію та демо-заголовок редактора для PATCH', async () => {
    const result = api.updateResource('res-18', 4, { title: 'Нове заняття' });
    const req = http.expectOne('http://127.0.0.1:4000/api/resources/res-18');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.headers.get('X-Demo-Role')).toBe('editor');
    expect(req.request.body).toEqual({ expectedVersion: 4, title: 'Нове заняття' });
    req.flush({ id: 'res-18', version: 5 });
    await expect(result).resolves.toMatchObject({ version: 5 });
  });

  it('повертає помилку 409 від API як відхилену операцію запису', async () => {
    const result = api.createBooking('res-18', 20, 'FITNESS-001', 'shortage-key');
    const req = http.expectOne('http://127.0.0.1:4000/api/requests');
    req.flush({ error: { code: 'INSUFFICIENT_AVAILABILITY', message: 'Недостатньо місць' } }, { status: 409, statusText: 'Conflict' });
    await expect(result).rejects.toMatchObject({ status: 409, error: { error: { code: 'INSUFFICIENT_AVAILABILITY' } } });
  });
});
