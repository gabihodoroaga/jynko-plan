// Unit tests for per-user Scion defaults session handling (PLAN-26), run with `npm run test:unit`.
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
import { SettingsService } from './settings.service';
import { ApiService } from './api.service';
import { ProjectService } from './project.service';
import { AuthService } from './auth.service';
import { UserScionDefaultsResponse } from '../models/project.model';

function response(template: string): UserScionDefaultsResponse {
  return {
    defaults: {
      scion_enabled: false,
      scion_always_auto: false,
      default_git_repo_url: '',
      default_base_branch: 'dev',
      scion_project_slug: 'global',
      scion_template: template,
      implement_harness: 'claude',
      review_harness: 'antigravity',
      implement_model: '',
      review_model: '',
      implement_prompt_template: '',
      review_prompt_template: '',
      followup_prompt_template: '',
    },
    builtin: { implement_prompt_template: 'i', review_prompt_template: 'r', followup_prompt_template: 'f' },
    placeholders: [],
  };
}

function setup() {
  const gets: Subject<unknown>[] = [];
  const puts: { body: unknown; reply: Subject<unknown> }[] = [];
  const api = {
    get: () => {
      const reply = new Subject<unknown>();
      gets.push(reply);
      return reply.asObservable();
    },
    put: (_path: string, body: unknown) => {
      const reply = new Subject<unknown>();
      puts.push({ body, reply });
      return reply.asObservable();
    },
  };
  const hooks: { onReset?: () => void; onReload?: () => void } = {};
  const authService = {
    registerSessionLifecycle: (h: { onReset?: () => void; onReload?: () => void }) => Object.assign(hooks, h),
  };
  const projectService = { activeProjectId: signal(''), activeProject: signal(null), projects: signal([]) };
  const injector = createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: 'root' },
      { provide: ApiService, useValue: api },
      { provide: ProjectService, useValue: projectService },
      { provide: AuthService, useValue: authService },
    ],
    Injector.NULL as EnvironmentInjector
  );
  const service = runInInjectionContext(injector, () => new SettingsService());
  const switchUser = () => {
    hooks.onReset?.();
    hooks.onReload?.();
  };
  return { service, gets, puts, switchUser };
}

test('switching user clears the cached defaults and reloads them for the new user', () => {
  const { service, gets, switchUser } = setup();
  service.loadUserScionDefaults();
  gets[0].next(response('user-a'));
  assert.equal(service.userScionDefaults()?.defaults.scion_template, 'user-a');

  switchUser();
  assert.equal(gets.length, 2, 'defaults are requested again for the new session');
  assert.equal(service.userScionDefaults(), null, "previous user's defaults are cleared");
  gets[1].next(response('user-b'));
  assert.equal(service.userScionDefaults()?.defaults.scion_template, 'user-b');
});

test('a session switch does not load defaults when they were never requested', () => {
  const { gets, switchUser } = setup();
  switchUser();
  assert.equal(gets.length, 0);
});

test("responses for the previous user's session are ignored", () => {
  const { service, gets, puts, switchUser } = setup();
  service.loadUserScionDefaults();
  gets[0].next(response('user-a'));
  service.updateUserScionDefault('scion_template', 'edited-by-a');
  assert.equal(puts.length, 1);

  switchUser();
  // Late replies from user A's requests must not overwrite user B's state.
  puts[0].reply.next(response('edited-by-a'));
  assert.equal(service.userScionDefaults(), null);
  gets[1].next(response('user-b'));
  puts[0].reply.error(new Error('late failure'));
  assert.equal(service.userScionDefaults()?.defaults.scion_template, 'user-b');
  assert.equal(service.userScionDefaultsError(), '');
});
