import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { routes, unsavedChangesGuard } from './app.routes';
import { StudioPageComponent } from './studio-page.component';

describe('маршрутизація клієнта', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] }).compileComponents();
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
  });

  it('створює кореневу оболонку з outlet для сторінок', () => {
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.nativeElement.querySelector('router-outlet')).toBeTruthy();
  });

  it('має окремі маршрути каталогу, деталей, редактора та невідомої адреси', () => {
    expect(routes.map((route) => route.path)).toEqual(['', 'resources/:id', 'editor', '**']);
  });

  it('не залишає редактор, якщо користувач скасовує перехід із незбереженою формою', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const page = fakeEditorPage(true);

    expect(unsavedChangesGuard(page, {} as never, {} as never, {} as never)).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('дозволяє залишити редактор після підтвердження або збереження форми', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    expect(unsavedChangesGuard(fakeEditorPage(true), {} as never, {} as never, {} as never)).toBe(true);
    expect(unsavedChangesGuard(fakeEditorPage(false), {} as never, {} as never, {} as never)).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
  });
});

function fakeEditorPage(dirty: boolean) {
  return {
    path: () => '/editor',
    editorDirty: () => dirty,
    canDeactivate: StudioPageComponent.prototype.canDeactivate,
  } as unknown as StudioPageComponent;
}
