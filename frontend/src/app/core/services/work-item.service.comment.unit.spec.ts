// Unit tests for the "Post comment" in-progress state (PLAN-22), run with `npm run test:unit`.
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
import { Subject } from 'rxjs';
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
    title: 'Item',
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

function setup() {
  const postCalls: { path: string; body: unknown; reply: Subject<unknown> }[] = [];
  const api = {
    get: () => new Subject<unknown>(),
    post: (path: string, body: unknown) => {
      const reply = new Subject<unknown>();
      postCalls.push({ path, body, reply });
      return reply.asObservable();
    },
  };
  const projectService = { projects: signal([]), activeProjectId: signal('p1') };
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
  service.items.set([makeItem('a'), makeItem('b')]);
  return { service, postCalls };
}

test('addComment marks the item as posting until the server replies and ignores repeated submits', () => {
  const { service, postCalls } = setup();
  let successes = 0;

  assert.equal(service.isPostingComment('a'), false);
  service.addComment('a', 'Hello', { onSuccess: () => successes++ });
  assert.equal(service.isPostingComment('a'), true);
  assert.equal(service.isPostingComment('b'), false, 'other items are not affected');

  // A second click / ⌘+Enter while the request is in flight must not send another request.
  service.addComment('a', 'Hello', { onSuccess: () => successes++ });
  assert.equal(postCalls.length, 1);
  assert.equal(postCalls[0].path, '/projects/p1/items/a/comments');

  postCalls[0].reply.next({ id: 'c1', work_item_id: 'a', body: 'Hello' });
  postCalls[0].reply.complete();

  assert.equal(service.isPostingComment('a'), false);
  assert.equal(successes, 1);
  assert.deepEqual(
    service.commentsByItem()['a'].map((c) => c.id),
    ['c1']
  );

  // Once the reply arrived, the user can post again.
  service.addComment('a', 'Again');
  assert.equal(postCalls.length, 2);
  assert.equal(service.isPostingComment('a'), true);
});

test('addComment clears the posting state and reports the error when the request fails', () => {
  const { service, postCalls } = setup();
  let errorMsg = '';

  service.addComment('a', 'Hello', { onError: (msg) => (errorMsg = msg) });
  assert.equal(service.isPostingComment('a'), true);

  postCalls[0].reply.error({ error: { error: 'boom' } });

  assert.equal(service.isPostingComment('a'), false);
  assert.equal(errorMsg, 'boom');
  assert.equal(service.commentsByItem()['a'], undefined);
});
