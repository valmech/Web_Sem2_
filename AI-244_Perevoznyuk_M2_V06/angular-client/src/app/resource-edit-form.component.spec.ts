import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ResourceEditFormComponent } from './resource-edit-form.component';
import type { Resource } from './fitness.models';

const resource: Resource = {
  id: 'res-18', categoryId: 'cat-03', title: 'Йога', description: 'Тренування', priceMinor: 50000,
  available: 5, isActive: true, version: 3, tags: ['йога'],
  details: { startsAt: '2026-12-04T09:00:00+02:00', durationMinutes: 60 },
};

describe('Reactive Form редагування заняття', () => {
  let fixture: ComponentFixture<ResourceEditFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ResourceEditFormComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(ResourceEditFormComponent);
    fixture.componentRef.setInput('resource', resource);
    fixture.componentRef.setInput('label', 'Форма A');
    fixture.detectChanges();
  });

  it('відхиляє тривалість меншу за 15 хвилин', () => {
    fixture.componentInstance.editForm.controls.duration.setValue('14');
    expect(fixture.componentInstance.editForm.invalid).toBe(true);
  });

  it('приймає граничну тривалість 15 і 180 хвилин', () => {
    const form = fixture.componentInstance.editForm;
    form.controls.duration.setValue('15');
    expect(form.controls.duration.valid).toBe(true);
    form.controls.duration.setValue('180');
    expect(form.controls.duration.valid).toBe(true);
  });

  it('не приймає дату початку без часового поясу або з неіснуючим днем', () => {
    const control = fixture.componentInstance.editForm.controls.startsAt;
    control.setValue('2026-12-04T09:00:00');
    expect(control.invalid).toBe(true);
    control.setValue('2026-02-30T09:00:00+02:00');
    expect(control.invalid).toBe(true);
  });
});
