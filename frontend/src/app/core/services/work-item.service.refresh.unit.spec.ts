// Unit tests for WorkItemService.refreshItemDetail (PLAN-20), run with `npm run test:unit` (tsc + node:test, no browser).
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

function makeItem(id: string, title: string, projectId = 'p1'): WorkItem {
  return {
    id,
    project_id: projectId,
    key: `HODO-${id}`,
    sequence_id: 1,
    title,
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

function setup(responses: Record<string, () => Observable<unknown>>) {
  const getCalls: string[] = [];
  const api = {
    get: (path: string) => {
      getCalls.push(path);
      const respond = responses[path];
      return respond ? respond() : of(null);
    },
  };
  const projectService = {
    projects: signal([]),
    activeProjectId: signal('p1'),
  };
  const authService = { registerSessionLifecycle: () => undefined, isSignedOut: () => false };
  const settingsService = { generalSettings: signal({ defaultWorkItemView: 'list' }) };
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
  service.items.set([makeItem('a', 'Old title')]);
  return { service, getCalls };
}

test('refreshItemDetail re-fetches the item, sub-items, comments and agents', async () => {
  const { service, getCalls } = setup({
    '/projects/p1/items/a': () => of(makeItem('a', 'Server title')),
    '/projects/p1/items/a/sub-items': () => of([{ id: 's1', title: 'Sub' }]),
    '/projects/p1/items/a/comments': () => of([{ id: 'c1', body: 'Hi' }]),
  });
  service.selectedItemId.set('a');

  await service.refreshItemDetail('a', 'p1');

  assert.deepEqual(
    [...getCalls].sort(),
    [
      '/projects/p1/items/a',
      '/projects/p1/items/a/agents',
      '/projects/p1/items/a/comments',
      '/projects/p1/items/a/sub-items',
    ]
  );
  assert.equal(service.items().find((i) => i.id === 'a')?.title, 'Server title');
  assert.equal(service.subItemsByItem()['a']?.length, 1);
  assert.equal(service.commentsByItem()['a']?.length, 1);
});

test('refreshItemDetail resolves even when requests fail and keeps local state', async () => {
  const fail = () => throwError(() => new Error('boom'));
  const { service } = setup({
    '/projects/p1/items/a': fail,
    '/projects/p1/items/a/sub-items': fail,
    '/projects/p1/items/a/comments': fail,
  });

  await service.refreshItemDetail('a');

  assert.equal(service.items().find((i) => i.id === 'a')?.title, 'Old title');
});
