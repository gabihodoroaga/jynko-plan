// Unit tests for WorkItemService.deleteItem (PLAN-17), run with `npm run test:unit` (tsc + node:test, no browser).
// Partially compiled Angular libraries (e.g. @angular/common) need the JIT compiler outside the CLI build.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EnvironmentInjector,
  Injector,
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { WorkItemService } from './work-item.service';
import { ApiService } from './api.service';
import { ProjectService } from './project.service';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import { WorkItem } from '../models/project.model';

function makeItem(id: string, projectId = 'p1'): WorkItem {
  return {
    id,
    project_id: projectId,
    key: `HODO-${id}`,
    sequence_id: 1,
    title: `Item ${id}`,
    description: '',
    status: 'TODO',
    priority: 'NONE',
    reporter_id: 'u1',
    label_ids: [],
    sub_item_count: 0,
    completed_sub_count: 0,
    created_at: '',
    updated_at: '',
  } as WorkItem;
}

function setup(deleteResult: () => Observable<unknown>) {
  const deleteCalls: string[] = [];
  const api = {
    delete: (path: string) => {
      deleteCalls.push(path);
      return deleteResult();
    },
  };
  const projectService = {
    projects: signal([]),
    activeProjectId: signal('p1'),
  };
  const authService = { registerSessionLifecycle: () => undefined };
  const settingsService = { generalSettings: signal({ defaultWorkItemView: 'list' }) };
  // A 'root'-scoped environment injector so `effect()` can resolve its root-provided scheduler.
  const injector = createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: 'root' },
      { provide: ApiService, useValue: api },
      { provide: ProjectService, useValue: projectService },
      { provide: AuthService, useValue: authService },
      { provide: SettingsService, useValue: settingsService },
    ],
    Injector.NULL as EnvironmentInjector
  );
  const service = runInInjectionContext(injector, () => new WorkItemService());
  service.items.set([makeItem('a'), makeItem('b')]);
  return { service, deleteCalls };
}

test('deleteItem resolves after the API succeeds and removes the item from local state', async () => {
  const { service, deleteCalls } = setup(() => of({ status: 'deleted' }));
  service.selectedItemId.set('a');

  await service.deleteItem('a');

  assert.deepEqual(deleteCalls, ['/projects/p1/items/a']);
  assert.deepEqual(
    service.items().map((i) => i.id),
    ['b']
  );
  assert.equal(service.selectedItemId(), null, 'selection is cleared so the drawer closes');
});

test('deleteItem keeps an unrelated selection', async () => {
  const { service } = setup(() => of({}));
  service.selectedItemId.set('b');
  await service.deleteItem('a');
  assert.equal(service.selectedItemId(), 'b');
});

test('deleteItem rejects and leaves local state untouched when the API fails', async () => {
  const { service } = setup(() => throwError(() => new Error('boom')));
  service.selectedItemId.set('a');

  await assert.rejects(service.deleteItem('a'), /boom/);

  assert.deepEqual(
    service.items().map((i) => i.id),
    ['a', 'b']
  );
  assert.equal(service.selectedItemId(), 'a');
});
