import { Routes } from '@angular/router';
import type { CanDeactivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { StudioPageComponent } from './studio-page.component';
import { FitnessApiService } from './fitness-api.service';
import type { ResolveFn } from '@angular/router';
import type { Resource } from './fitness.models';

export const resourceResolver: ResolveFn<Resource> = (route) => inject(FitnessApiService).getResource(route.paramMap.get('id') ?? '');

export const unsavedChangesGuard: CanDeactivateFn<StudioPageComponent> = (component) => component.canDeactivate();

export const routes: Routes = [
  { path: '', component: StudioPageComponent },
  { path: 'resources/:id', component: StudioPageComponent, resolve: { resource: resourceResolver } },
  { path: 'editor', component: StudioPageComponent, canDeactivate: [unsavedChangesGuard] },
  { path: 'editor/new', component: StudioPageComponent, canDeactivate: [unsavedChangesGuard] },
  { path: 'editor/:id', component: StudioPageComponent, canDeactivate: [unsavedChangesGuard] },
  { path: '**', component: StudioPageComponent },
];
