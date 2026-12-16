import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SettingsService } from '../../core/services/settings.service';
import { ProjectService } from '../../core/services/project.service';
import { PageService } from '../../core/services/page.service';
import { AuthService } from '../../core/services/auth.service';
import { PwaService } from '../../core/services/pwa.service';
import { DropdownComponent, DropdownOption } from '../../shared/components/dropdown.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge.component';
import { ModalComponent } from '../../shared/components/modal.component';
import { YokoIconComponent } from '../../shared/icons/yoko-icon.component';
import { CopyButtonComponent } from '../../shared/components/copy-button.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog.component';
import { DiffLine, ScionPromptKind, diffLines, promptsDiffer, resolveDefaultPrompt } from '../../shared/utils/scion-prompts';
import { ALL_STATUSES, Project, ProjectMember, ProjectRole, ScionDefaults } from '../../core/models/project.model';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, DropdownComponent, StatusBadgeComponent, ModalComponent, YokoIconComponent, CopyButtonComponent, ConfirmDialogComponent],
  template: `
    <div class="w-full p-4 sm:p-6 space-y-6 bg-white min-h-full">
      <!-- Top Settings Header -->
      <div class="border-b border-slate-200 pb-4 space-y-2.5">
        <h1 class="text-lg font-semibold text-slate-900">Settings</h1>

        <!-- Mobile In-Page Scope Switcher (General vs Per-Project) -->
        <div class="md:hidden flex flex-wrap items-center gap-1.5" data-testid="mobile-settings-scope-switcher">
          <button
            type="button"
            (click)="settingsService.activeScope.set('GENERAL')"
            class="px-2.5 py-1 rounded-md border text-xs font-medium transition-colors"
            [ngClass]="
              settingsService.activeScope() === 'GENERAL'
                ? 'bg-sky-50 border-sky-200 text-sky-700'
                : 'bg-white border-slate-200 text-slate-600'
            "
          >
            General Settings
          </button>
          @for (proj of projectService.projects(); track proj.id) {
            <button
              type="button"
              (click)="projectService.selectProject(proj.id); settingsService.activeScope.set('PROJECT')"
              class="px-2.5 py-1 rounded-md border text-xs font-medium transition-colors inline-flex items-center gap-1.5"
              [ngClass]="
                settingsService.activeScope() === 'PROJECT' && projectService.activeProjectId() === proj.id
                  ? 'bg-sky-50 border-sky-200 text-sky-700'
                  : 'bg-white border-slate-200 text-slate-600'
              "
            >
              <span>{{ proj.name }}</span>
              <span class="font-mono text-[10px] opacity-75">{{ proj.key_prefix }}</span>
            </button>
          }
        </div>
      </div>

      @if (settingsService.activeScope() === 'GENERAL') {
        <!-- ==================== 1. GENERAL APP SETTINGS ==================== -->
        @let gen = settingsService.generalSettings();
        <div class="space-y-5">
          <!-- Card 1: Application & Interface Preferences -->
          <div class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4">
            <div class="border-b border-slate-100 pb-3">
              <h2 class="text-sm font-semibold text-slate-900">Application & Interface Preferences</h2>
              <p class="text-xs text-slate-500">
                Global workspace-free shell defaults and display preferences across Work and Wiki sections.
              </p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Instance Display Name</label>
                <div class="relative">
                  <input
                    #instanceNameInput
                    type="text"
                    [ngModel]="gen.instanceName"
                    [ngModelOptions]="{ updateOn: 'blur' }"
                    (ngModelChange)="settingsService.updateGeneral('instanceName', $event)"
                    (keydown.enter)="$any($event.target).blur()"
                    aria-label="Instance display name"
                    class="w-full px-3 pr-9 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                  />
                  <app-copy-button
                    class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                    [source]="instanceNameInput"
                    label="Copy instance display name"
                    testId="settings-copy-instance-name"
                  ></app-copy-button>
                </div>
              </div>

              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Default Landing Section</label>
                <app-dropdown
                  [options]="landingRouteOptions"
                  [value]="gen.defaultLandingRoute"
                  (valueChange)="settingsService.updateGeneral('defaultLandingRoute', $event)"
                  [fullWidth]="true"
                  ariaLabel="Default landing section"
                ></app-dropdown>
              </div>

              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Default Work Items View</label>
                <app-dropdown
                  [options]="workItemViewOptions"
                  [value]="gen.defaultWorkItemView"
                  (valueChange)="settingsService.updateGeneral('defaultWorkItemView', $event)"
                  [fullWidth]="true"
                  ariaLabel="Default work items view"
                ></app-dropdown>
              </div>
            </div>

            <div class="divide-y divide-slate-100 pt-2">
              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Compact Table & List Rows</div>
                  <div class="text-[11px] text-slate-500">
                    Use dense 36px rows in Work Items List, My Work, and Spreadsheet views.
                  </div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.compactTableRows"
                  (change)="settingsService.updateGeneral('compactTableRows', $any($event.target).checked)"
                />
              </label>

              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Show Sub-Item Progress on Kanban Cards</div>
                  <div class="text-[11px] text-slate-500">
                    Display completed sub-item counters (e.g., 2/3) on Board and Timeline cards.
                  </div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.showSubItemProgressOnCards"
                  (change)="settingsService.updateGeneral('showSubItemProgressOnCards', $any($event.target).checked)"
                />
              </label>

              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Enable Global Keyboard Shortcuts</div>
                  <div class="text-[11px] text-slate-500">
                    Allow single-key shortcuts for quick work item creation and navigation.
                  </div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.enableKeyboardShortcuts"
                  (change)="settingsService.updateGeneral('enableKeyboardShortcuts', $any($event.target).checked)"
                />
              </label>
            </div>
          </div>

          <!-- Card 1b: Default Scion Options for New Projects (PLAN-26) -->
          <div
            data-testid="general-scion-defaults-card"
            class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4"
          >
            <div class="border-b border-slate-100 pb-3">
              <h2 class="text-sm font-semibold text-slate-900">Default Scion Options for New Projects</h2>
              <p class="text-xs text-slate-500">
                Scion agent options and prompt templates copied into every new project you create. Existing projects
                are not changed; use <span class="font-medium">Compare with default</span> and
                <span class="font-medium">Update from default</span> in a project's settings to sync its prompts.
              </p>
            </div>

            @if (settingsService.userScionDefaultsError(); as defErr) {
              <div role="alert" class="px-2.5 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {{ defErr }}
              </div>
            }

            @let sd = settingsService.userScionDefaults();
            @if (sd) {
              @let udef = sd.defaults;
              <div class="divide-y divide-slate-100">
              <label class="py-2 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Enable Scion Slash Commands</div>
                  <div class="text-[11px] text-slate-500">New projects allow members to trigger Scion agents from work item comments.</div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  aria-label="Toggle default Scion AI Agents for new projects"
                  data-testid="default-scion-enabled-toggle"
                  class="jynko-switch"
                  [checked]="udef.scion_enabled"
                  (change)="settingsService.updateUserScionDefault('scion_enabled', $any($event.target).checked)"
                />
              </label>
              <label class="py-2 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Always use auto agent (--agent=auto)</div>
                  <div class="text-[11px] text-slate-500">New projects pick the first available matching agent when no target agent is specified.</div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  aria-label="Toggle default always use auto Scion agent for new projects"
                  data-testid="default-scion-always-auto-toggle"
                  class="jynko-switch"
                  [checked]="udef.scion_always_auto"
                  (change)="settingsService.updateUserScionDefault('scion_always_auto', $any($event.target).checked)"
                />
              </label>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div class="sm:col-span-2">
                  <label for="default-scion-repo-url" class="block text-xs font-medium text-slate-700 mb-1">Default Git Repository URL</label>
                  <div class="relative">
                    <input
                      #defaultRepoUrlInput
                      id="default-scion-repo-url"
                      type="text"
                      aria-label="Default Git Repo URL for new projects"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="udef.default_git_repo_url"
                      (blur)="settingsService.updateUserScionDefault('default_git_repo_url', $any($event.target).value.trim())"
                      (keydown.enter)="$any($event.target).blur()"
                      placeholder="https://github.com/org/repo"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="defaultRepoUrlInput"
                      label="Copy default git repository url"
                      testId="settings-copy-default-repo-url"
                    ></app-copy-button>
                  </div>
                </div>
                <div>
                  <label for="default-scion-base-branch" class="block text-xs font-medium text-slate-700 mb-1">Default Base Branch</label>
                  <div class="relative">
                    <input
                      #defaultBaseBranchInput
                      id="default-scion-base-branch"
                      type="text"
                      aria-label="Default Base Branch for new projects"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="udef.default_base_branch"
                      (blur)="settingsService.updateUserScionDefault('default_base_branch', $any($event.target).value.trim() || 'dev')"
                      (keydown.enter)="$any($event.target).blur()"
                      placeholder="dev"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="defaultBaseBranchInput"
                      label="Copy default base branch"
                      testId="settings-copy-default-base-branch"
                    ></app-copy-button>
                  </div>
                </div>
                <div>
                  <label for="default-scion-project-slug" class="block text-xs font-medium text-slate-700 mb-1">Scion Project Slug</label>
                  <div class="relative">
                    <input
                      #defaultProjectSlugInput
                      id="default-scion-project-slug"
                      type="text"
                      aria-label="Default Scion Project Slug for new projects"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="udef.scion_project_slug"
                      (blur)="settingsService.updateUserScionDefault('scion_project_slug', $any($event.target).value.trim() || 'global')"
                      (keydown.enter)="$any($event.target).blur()"
                      placeholder="global"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="defaultProjectSlugInput"
                      label="Copy scion project slug"
                      testId="settings-copy-default-project-slug"
                    ></app-copy-button>
                  </div>
                </div>
                <div>
                  <label for="default-scion-template" class="block text-xs font-medium text-slate-700 mb-1">Scion Agent Template</label>
                  <div class="relative">
                    <input
                      #defaultTemplateInput
                      id="default-scion-template"
                      type="text"
                      aria-label="Default Scion Template for new projects"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="udef.scion_template"
                      (blur)="settingsService.updateUserScionDefault('scion_template', $any($event.target).value.trim() || 'jynko-dev')"
                      (keydown.enter)="$any($event.target).blur()"
                      placeholder="jynko-dev"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="defaultTemplateInput"
                      label="Copy scion agent template"
                      testId="settings-copy-default-template"
                    ></app-copy-button>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-slate-700 mb-1">Implement Harness</label>
                    <app-dropdown
                      [options]="harnessOptions"
                      [value]="udef.implement_harness"
                      (valueChange)="settingsService.updateUserScionDefault('implement_harness', $event)"
                      [fullWidth]="true"
                      ariaLabel="Default implement harness for new projects"
                    ></app-dropdown>
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-slate-700 mb-1">Review Harness</label>
                    <app-dropdown
                      [options]="harnessOptions"
                      [value]="udef.review_harness"
                      (valueChange)="settingsService.updateUserScionDefault('review_harness', $event)"
                      [fullWidth]="true"
                      ariaLabel="Default review harness for new projects"
                    ></app-dropdown>
                  </div>
                </div>

                <div>
                  <label for="default-scion-implement-model" class="block text-xs font-medium text-slate-700 mb-1">Implement model</label>
                  <div class="relative">
                    <input
                      #defaultImplementModelInput
                      id="default-scion-implement-model"
                      type="text"
                      aria-label="Default implement model for new projects"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="udef.implement_model"
                      (blur)="settingsService.updateUserScionDefault('implement_model', $any($event.target).value.trim())"
                      (keydown.enter)="$any($event.target).blur()"
                      placeholder="Harness default (e.g. medium, claude-opus-5-5)"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="defaultImplementModelInput"
                      label="Copy implement model"
                      testId="settings-copy-default-implement-model"
                    ></app-copy-button>
                  </div>
                </div>
                <div>
                  <label for="default-scion-review-model" class="block text-xs font-medium text-slate-700 mb-1">Review model</label>
                  <div class="relative">
                    <input
                      #defaultReviewModelInput
                      id="default-scion-review-model"
                      type="text"
                      aria-label="Default review model for new projects"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="udef.review_model"
                      (blur)="settingsService.updateUserScionDefault('review_model', $any($event.target).value.trim())"
                      (keydown.enter)="$any($event.target).blur()"
                      placeholder="Harness default (e.g. large)"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="defaultReviewModelInput"
                      label="Copy review model"
                      testId="settings-copy-default-review-model"
                    ></app-copy-button>
                  </div>
                </div>
              </div>

              <div class="space-y-3 pt-1">
              <div>
                <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label for="default-scion-implement-prompt" class="text-xs font-medium text-slate-700">
                    Implement Prompt Template (<code class="font-mono">/implement</code>, <code class="font-mono">/plan</code>)
                  </label>
                  <button
                    type="button"
                    aria-label="Reset default implement prompt template to built-in"
                    (click)="settingsService.updateUserScionDefault('implement_prompt_template', '')"
                    class="text-[11px] text-sky-700 hover:text-sky-800 hover:underline"
                  >
                    Reset to built-in
                  </button>
                </div>
                <div class="relative">
                  <textarea
                    #defaultImplementPromptInput
                    id="default-scion-implement-prompt"
                    rows="5"
                    aria-label="Default implement prompt template"
                    [ngModel]="udef.implement_prompt_template || sd.builtin.implement_prompt_template"
                    (blur)="saveUserDefaultPrompt('implement', $any($event.target).value)"
                    class="w-full px-3 pr-9 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                  ></textarea>
                  <app-copy-button
                    class="absolute top-1.5 right-1.5 flex"
                    [source]="defaultImplementPromptInput"
                    label="Copy default implement prompt template"
                    testId="settings-copy-default-implement-prompt"
                  ></app-copy-button>
                </div>
              </div>
              <div>
                <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label for="default-scion-review-prompt" class="text-xs font-medium text-slate-700">
                    Review Prompt Template (<code class="font-mono">/review</code>)
                  </label>
                  <button
                    type="button"
                    aria-label="Reset default review prompt template to built-in"
                    (click)="settingsService.updateUserScionDefault('review_prompt_template', '')"
                    class="text-[11px] text-sky-700 hover:text-sky-800 hover:underline"
                  >
                    Reset to built-in
                  </button>
                </div>
                <div class="relative">
                  <textarea
                    #defaultReviewPromptInput
                    id="default-scion-review-prompt"
                    rows="5"
                    aria-label="Default review prompt template"
                    [ngModel]="udef.review_prompt_template || sd.builtin.review_prompt_template"
                    (blur)="saveUserDefaultPrompt('review', $any($event.target).value)"
                    class="w-full px-3 pr-9 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                  ></textarea>
                  <app-copy-button
                    class="absolute top-1.5 right-1.5 flex"
                    [source]="defaultReviewPromptInput"
                    label="Copy default review prompt template"
                    testId="settings-copy-default-review-prompt"
                  ></app-copy-button>
                </div>
              </div>
              <div>
                <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label for="default-scion-followup-prompt" class="text-xs font-medium text-slate-700">
                    Follow-up Prompt Template (<code class="font-mono">/fix</code>, <code class="font-mono">/ask</code>)
                  </label>
                  <button
                    type="button"
                    aria-label="Reset default follow-up prompt template to built-in"
                    (click)="settingsService.updateUserScionDefault('followup_prompt_template', '')"
                    class="text-[11px] text-sky-700 hover:text-sky-800 hover:underline"
                  >
                    Reset to built-in
                  </button>
                </div>
                <div class="relative">
                  <textarea
                    #defaultFollowupPromptInput
                    id="default-scion-followup-prompt"
                    rows="4"
                    aria-label="Default follow-up prompt template"
                    [ngModel]="udef.followup_prompt_template || sd.builtin.followup_prompt_template"
                    (blur)="saveUserDefaultPrompt('followup', $any($event.target).value)"
                    class="w-full px-3 pr-9 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300"
                  ></textarea>
                  <app-copy-button
                    class="absolute top-1.5 right-1.5 flex"
                    [source]="defaultFollowupPromptInput"
                    label="Copy default follow-up prompt template"
                    testId="settings-copy-default-followup-prompt"
                  ></app-copy-button>
                </div>
              </div>
              </div>
            } @else if (!settingsService.userScionDefaultsError()) {
              <div class="text-xs text-slate-500">Loading default Scion options…</div>
            }
          </div>

          <!-- Card 2: Notifications & Digest (Mock) -->
          <div class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-3">
            <div class="border-b border-slate-100 pb-3">
              <h2 class="text-sm font-semibold text-slate-900">Notifications & Activity Digest</h2>
              <p class="text-xs text-slate-500">
                Choose which cross-project updates trigger alerts for {{ authService.currentUser().email }}.
              </p>
            </div>

            <div class="divide-y divide-slate-100">
              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Daily "My Work" Morning Digest</div>
                  <div class="text-[11px] text-slate-500">
                    Send a summary of assigned items due this week across all projects at 08:30.
                  </div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.dailyMorningDigest"
                  (change)="settingsService.updateGeneral('dailyMorningDigest', $any($event.target).checked)"
                />
              </label>

              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Work Item Assignment & Comment Mentions</div>
                  <div class="text-[11px] text-slate-500">
                    Notify immediately when an item is assigned to you or someone mentions you in a comment.
                  </div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.notifyOnAssignment"
                  (change)="settingsService.updateGeneral('notifyOnAssignment', $any($event.target).checked)"
                />
              </label>

              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Wiki Page Lock / Unlock Events</div>
                  <div class="text-[11px] text-slate-500">
                    Notify when a locked specification or runbook page you authored is unlocked.
                  </div>
                </div>
                <input
                  type="checkbox"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.notifyOnWikiUnlock"
                  (change)="settingsService.updateGeneral('notifyOnWikiUnlock', $any($event.target).checked)"
                />
              </label>
            </div>
          </div>

          <!-- Card 3: Progressive Web App (PWA) & Offline Options -->
          <div
            data-testid="pwa-settings-card"
            class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4"
          >
            <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 class="text-sm font-semibold text-slate-900">Progressive Web App (PWA) & Offline Options</h2>
                <p class="text-xs text-slate-500">
                  Install Jynko as a standalone desktop or mobile app with offline asset caching and background updates.
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span
                  class="px-2 py-0.5 rounded-full border text-[11px] font-medium"
                  [ngClass]="
                    pwaService.isStandalone()
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-100 border-slate-200 text-slate-600'
                  "
                >
                  {{ pwaService.isStandalone() ? 'Installed (Standalone)' : 'Browser Tab' }}
                </span>
                <span
                  class="px-2 py-0.5 rounded-full border text-[11px] font-medium"
                  [ngClass]="
                    pwaService.isOnline()
                      ? 'bg-sky-50 border-sky-200 text-sky-700'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                  "
                >
                  {{ pwaService.isOnline() ? 'Online' : 'Offline' }}
                </span>
              </div>
            </div>

            <!-- PWA Status Summary & Action Bar -->
            <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md bg-slate-50 border border-slate-200/80">
              <div class="text-xs text-slate-600 space-y-0.5">
                <div class="font-medium text-slate-800">
                  Service Worker: {{ pwaService.swEnabled() ? 'Active (ngsw-worker.js)' : 'Disabled (on-demand)' }}
                </div>
                @if (pwaService.lastCheckedAt(); as ts) {
                  <div class="text-[11px] font-mono text-slate-400">Last checked: {{ ts }}</div>
                }
                @if (pwaService.statusMessage(); as msg) {
                  <div class="text-[11px] text-sky-700">{{ msg }}</div>
                }
              </div>

              <div class="flex flex-wrap items-center gap-2">
                @if (!pwaService.isStandalone()) {
                  <button
                    type="button"
                    aria-label="Install Jynko PWA from settings"
                    (click)="pwaService.promptInstall()"
                    class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors"
                  >
                    Install Jynko App
                  </button>
                }
                @if (pwaService.swEnabled()) {
                  <button
                    type="button"
                    aria-label="Disable service worker"
                    (click)="pwaService.disableServiceWorker()"
                    class="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors"
                  >
                    Disable service worker
                  </button>
                } @else {
                  <button
                    type="button"
                    aria-label="Enable service worker"
                    (click)="pwaService.enableServiceWorker()"
                    class="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors"
                  >
                    Enable service worker
                  </button>
                }
                <button
                  type="button"
                  aria-label="Check for PWA updates"
                  [disabled]="pwaService.checkingForUpdate()"
                  (click)="pwaService.checkForUpdates()"
                  class="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-50 transition-colors"
                >
                  {{ pwaService.checkingForUpdate() ? 'Checking...' : 'Check for updates' }}
                </button>
                @if (pwaService.updateAvailable()) {
                  <button
                    type="button"
                    aria-label="Activate PWA update and reload"
                    (click)="pwaService.applyUpdateAndReload()"
                    class="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
                  >
                    Reload to update
                  </button>
                }
                <button
                  type="button"
                  aria-label="Clear PWA cache"
                  (click)="pwaService.clearCacheAndReload()"
                  class="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-medium text-slate-600 transition-colors"
                >
                  Reset cache
                </button>
              </div>
            </div>

            <!-- Native <details> disclosure for platform install instructions (content-first noise reduction) -->
            @if (!pwaService.isStandalone()) {
              <details
                [attr.open]="pwaService.showInstallGuide() ? '' : null"
                class="rounded-md border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-600"
              >
                <summary class="cursor-pointer font-medium text-slate-700 select-none">
                  How to install Jynko on desktop or mobile
                </summary>
                <p class="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                  {{ pwaService.getInstallInstructions() }}
                </p>
              </details>
            }

            <!-- Configurable PWA Toggle Preferences -->
            <div class="divide-y divide-slate-100">
              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Auto-Check for Application Updates</div>
                  <div class="text-[11px] text-slate-500">
                    Periodically check for new Jynko releases in the background and show a non-blocking reload toast.
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Toggle PWA auto update"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.pwaAutoUpdate"
                  (change)="settingsService.updateGeneral('pwaAutoUpdate', $any($event.target).checked)"
                />
              </label>

              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Show "Install Jynko App" in User Menu</div>
                  <div class="text-[11px] text-slate-500">
                    Display a quick install action in the top-right account card whenever Jynko is running in a browser tab.
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Toggle PWA install menu shortcut"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.pwaShowInstallAction"
                  (change)="settingsService.updateGeneral('pwaShowInstallAction', $any($event.target).checked)"
                />
              </label>

              <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Show Offline Connection Badge</div>
                  <div class="text-[11px] text-slate-500">
                    Show a compact status pill in the top header when offline cached read mode is active.
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Toggle PWA offline indicator"
                  [attr.switch]="''"
                  role="switch"
                  class="jynko-switch"
                  [checked]="gen.pwaOfflineBanner"
                  (change)="settingsService.updateGeneral('pwaOfflineBanner', $any($event.target).checked)"
                />
              </label>
            </div>
          </div>

          <!-- Card 4: Google Cloud IAP & Identity Context -->
          <div class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-3">
            <div class="flex items-center justify-between">
              <div>
                <h2 class="text-sm font-semibold text-slate-900">Google Cloud IAP & Session Identity</h2>
                <p class="text-xs text-slate-500">
                  Zero-trust identity extracted from Google Cloud Identity-Aware Proxy headers.
                </p>
              </div>
              <span class="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium">
                IAP Authenticated
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
              <div class="p-3 rounded-[4px] bg-[#F9FAFB] border border-[#ECEEF2]">
                <div class="text-[11px] font-medium text-[#6B7280]">User ID</div>
                <div class="font-mono font-medium text-[#111827] mt-0.5">{{ authService.currentUser().user_id }}</div>
              </div>
              <div class="p-3 rounded-[4px] bg-[#F9FAFB] border border-[#ECEEF2]">
                <div class="text-[11px] font-medium text-[#6B7280]">Authenticated email</div>
                <div class="font-mono font-medium text-[#111827] mt-0.5">{{ authService.currentUser().email }}</div>
              </div>
              <div class="p-3 rounded-[4px] bg-[#F9FAFB] border border-[#ECEEF2]">
                <div class="text-[11px] font-medium text-[#6B7280]">Display name</div>
                <div class="font-medium text-[#111827] mt-0.5">{{ authService.currentUser().name }}</div>
              </div>
            </div>
          </div>
        </div>
      } @else {
        <!-- ==================== 2. PER-PROJECT SETTINGS ==================== -->
        @if (projectService.activeProject(); as proj) {
          @let pset = settingsService.activeProjectSettings();
          <div class="space-y-5">
            <!-- Active Project Bar -->
            <div class="bg-white border border-slate-200 rounded-lg p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <span class="text-xs font-semibold text-slate-600">Configuring Project:</span>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800">
                  <span>{{ proj.name }}</span>
                  <span class="font-mono text-[10px] px-1 rounded bg-slate-200/70 text-slate-600">
                    {{ proj.key_prefix }}
                  </span>
                </div>
              </div>

              <span class="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-medium">
                Your Role in {{ proj.name }}: {{ projectService.currentUserRole() }}
              </span>
            </div>

            <!-- Card 1: Project Identity & Firestore Metadata -->
            <div class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 class="text-sm font-semibold text-slate-900">
                    Project Identity & Metadata — {{ proj.name }}
                  </h2>
                  <p class="text-xs text-slate-500">
                    Firestore root document <code class="font-mono">projects/{{ proj.id }}</code> · Next work item key: <code class="font-mono">{{ proj.key_prefix }}-{{ proj.item_seq + 1 }}</code>
                  </p>
                </div>
                <button
                  type="button"
                  (click)="openProjectWikiCollection(proj)"
                  aria-label="Open project Wiki collection from settings"
                  class="jynko-btn-outline jynko-btn-compact text-[#2B4EC7]"
                >
                  <app-yoko-icon name="book" [size]="16" />
                  <span>Open "{{ proj.name }}" Wiki collection →</span>
                </button>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Project Name</label>
                  <div class="relative">
                    <input
                      #projectNameInput
                      type="text"
                      [ngModel]="proj.name"
                      [ngModelOptions]="{ updateOn: 'blur' }"
                      (ngModelChange)="updateProjectField(proj.id, 'name', $event)"
                      (keydown.enter)="$any($event.target).blur()"
                      [disabled]="!projectService.isAdmin()"
                      aria-label="Project setting name"
                      class="w-full px-3 pr-9 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:opacity-60 disabled:bg-slate-50"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="projectNameInput"
                      label="Copy project name"
                      testId="settings-copy-project-name"
                    ></app-copy-button>
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Key Prefix</label>
                  <div class="relative">
                    <input
                      #keyPrefixInput
                      type="text"
                      [ngModel]="proj.key_prefix"
                      [ngModelOptions]="{ updateOn: 'blur' }"
                      (ngModelChange)="updateProjectField(proj.id, 'key_prefix', $event)"
                      (keydown.enter)="$any($event.target).blur()"
                      [disabled]="!projectService.isAdmin()"
                      aria-label="Project setting key prefix"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono uppercase bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:opacity-60 disabled:bg-slate-50"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="keyPrefixInput"
                      label="Copy key prefix"
                      testId="settings-copy-key-prefix"
                    ></app-copy-button>
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <div class="relative">
                    <input
                      #projectDescriptionInput
                      type="text"
                      [ngModel]="proj.description"
                      [ngModelOptions]="{ updateOn: 'blur' }"
                      (ngModelChange)="updateProjectField(proj.id, 'description', $event)"
                      (keydown.enter)="$any($event.target).blur()"
                      [disabled]="!projectService.isAdmin()"
                      aria-label="Project setting description"
                      class="w-full px-3 pr-9 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:opacity-60 disabled:bg-slate-50"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="projectDescriptionInput"
                      label="Copy project description"
                      testId="settings-copy-project-description"
                    ></app-copy-button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Card 1b: Project Appearance — Background Colour (PLAN-4) -->
            <div
              data-testid="project-appearance-card"
              class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4"
            >
              <div class="border-b border-slate-100 pb-3">
                <h2 class="text-sm font-semibold text-slate-900">Project Appearance ({{ proj.name }})</h2>
                <p class="text-xs text-slate-500">
                  Pick a background colour for this project's pages (Overview, Work items, Cycles, Epics, Modules)
                  so you can tell projects apart at a glance.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="Project background color"
                class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2"
              >
                @for (color of settingsService.projectBackgroundColors; track color.key) {
                  @let isSelected = pset.backgroundColor === color.key;
                  <button
                    type="button"
                    role="radio"
                    [attr.aria-checked]="isSelected"
                    [attr.aria-label]="'Set project background color ' + color.label"
                    [attr.data-color-key]="color.key"
                    [disabled]="!projectService.isAdmin()"
                    (click)="settingsService.updateActiveProjectSetting('backgroundColor', color.key)"
                    class="flex items-center gap-2 px-2.5 py-2 rounded-md border text-left text-xs font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    [ngClass]="
                      isSelected
                        ? 'border-sky-500 ring-1 ring-sky-500 text-slate-900'
                        : 'border-slate-200 text-slate-700 hover:border-slate-300'
                    "
                    [style.background-color]="color.canvas"
                  >
                    <span
                      class="w-4 h-4 rounded-full border border-black/10 shrink-0"
                      [style.background-color]="color.swatch"
                    ></span>
                    <span class="truncate">{{ color.label }}</span>
                    @if (isSelected) {
                      <app-yoko-icon name="check" [size]="16" class="ml-auto text-[#2B4EC7]" />
                    }
                  </button>
                }
              </div>
            </div>

            <!-- Card 2: Work Item & Cycle Workflow Defaults (Per-Project Mock Settings) -->
            <div class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4">
              <div class="border-b border-slate-100 pb-3">
                <h2 class="text-sm font-semibold text-slate-900">Work Item & Cycle Defaults ({{ proj.name }})</h2>
                <p class="text-xs text-slate-500">
                  Configure default status, priority, estimation scale, and sprint cycle automation for this project.
                </p>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Default New Item Status</label>
                  <app-dropdown
                    [options]="defaultStatusOptions"
                    [value]="pset.defaultNewItemStatus"
                    (valueChange)="settingsService.updateActiveProjectSetting('defaultNewItemStatus', $event)"
                    [disabled]="!projectService.isAdmin()"
                    [fullWidth]="true"
                    ariaLabel="Default new item status"
                  ></app-dropdown>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Default New Item Priority</label>
                  <app-dropdown
                    [options]="defaultPriorityOptions"
                    [value]="pset.defaultNewItemPriority"
                    (valueChange)="settingsService.updateActiveProjectSetting('defaultNewItemPriority', $event)"
                    [disabled]="!projectService.isAdmin()"
                    [fullWidth]="true"
                    ariaLabel="Default new item priority"
                  ></app-dropdown>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Story Point Scale</label>
                  <app-dropdown
                    [options]="estimationScaleOptions"
                    [value]="pset.estimationScale"
                    (valueChange)="settingsService.updateActiveProjectSetting('estimationScale', $event)"
                    [disabled]="!projectService.isAdmin()"
                    [fullWidth]="true"
                    ariaLabel="Story point estimation scale"
                  ></app-dropdown>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Cycle Length</label>
                  <app-dropdown
                    [options]="cycleDurationOptions"
                    [value]="pset.cycleDurationWeeks"
                    (valueChange)="settingsService.updateActiveProjectSetting('cycleDurationWeeks', $event)"
                    [disabled]="!projectService.isAdmin()"
                    [fullWidth]="true"
                    ariaLabel="Default cycle duration"
                  ></app-dropdown>
                </div>
              </div>

              <div class="divide-y divide-slate-100 pt-1">
                <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div class="text-xs font-medium text-slate-800">Auto-Assign New Work Items to Module Lead</div>
                    <div class="text-[11px] text-slate-500">
                      Automatically assign newly created items to the lead of the selected Module.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    [attr.switch]="''"
                    role="switch"
                    aria-label="Toggle auto-assign new work items to module lead"
                    class="jynko-switch"
                    [checked]="pset.autoAssignToLead"
                    [disabled]="!projectService.isAdmin()"
                    (change)="settingsService.updateActiveProjectSetting('autoAssignToLead', $any($event.target).checked)"
                  />
                </label>

                <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div class="text-xs font-medium text-slate-800">Auto-Rollover Unfinished Cycle Work Items</div>
                    <div class="text-[11px] text-slate-500">
                      Move incomplete items from a closing Cycle into the next planned Cycle automatically.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    [attr.switch]="''"
                    role="switch"
                    aria-label="Toggle auto-rollover unfinished cycle work items"
                    class="jynko-switch"
                    [checked]="pset.autoRolloverUnfinishedCycleItems"
                    [disabled]="!projectService.isAdmin()"
                    (change)="settingsService.updateActiveProjectSetting('autoRolloverUnfinishedCycleItems', $any($event.target).checked)"
                  />
                </label>

                <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div class="text-xs font-medium text-slate-800">Require Point Estimate Before "In Progress"</div>
                    <div class="text-[11px] text-slate-500">
                      Prompt team members to set an effort estimate before transitioning an item to IN_PROGRESS.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    [attr.switch]="''"
                    role="switch"
                    aria-label="Toggle require point estimate before in progress"
                    class="jynko-switch"
                    [checked]="pset.requireEstimateBeforeInProgress"
                    [disabled]="!projectService.isAdmin()"
                    (change)="settingsService.updateActiveProjectSetting('requireEstimateBeforeInProgress', $any($event.target).checked)"
                  />
                </label>
              </div>

              <!-- Kanban Board Visible Status Columns Configuration -->
              <div class="pt-3 border-t border-slate-100 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div class="text-xs font-medium text-slate-800">
                      Kanban Board Visible Columns ({{ settingsService.visibleBoardStatuses().length }}/{{ allStatuses.length }})
                    </div>
                    <div class="text-[11px] text-slate-500">
                      Choose which workflow statuses are displayed as columns on the Kanban board (e.g., hide Cancelled).
                    </div>
                  </div>
                  <div class="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      [disabled]="!projectService.isAdmin()"
                      (click)="settingsService.resetBoardColumnsToDefault()"
                      class="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium disabled:opacity-50"
                    >
                      Default (Hide Cancelled)
                    </button>
                    <button
                      type="button"
                      [disabled]="!projectService.isAdmin()"
                      (click)="settingsService.showAllBoardColumns()"
                      class="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sky-700 font-medium disabled:opacity-50"
                    >
                      Show All
                    </button>
                  </div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  @for (st of allStatuses; track st.value) {
                    @let isColVisible = settingsService.isBoardColumnVisible(st.value);
                    <label
                      class="flex items-center justify-between gap-2 px-3 py-2 rounded-md border cursor-pointer transition-colors"
                      [ngClass]="
                        isColVisible
                          ? 'bg-sky-50/40 border-sky-200'
                          : 'bg-slate-50 border-slate-200 opacity-70'
                      "
                    >
                      <app-status-badge [status]="st.value"></app-status-badge>
                      <input
                        type="checkbox"
                        [attr.switch]="''"
                        [checked]="isColVisible"
                        [disabled]="!projectService.isAdmin() || (isColVisible && settingsService.visibleBoardStatuses().length <= 1)"
                        (change)="settingsService.toggleBoardColumn(st.value)"
                        class="jynko-switch"
                      />
                    </label>
                  }
                </div>
              </div>
            </div>

            <!-- Card 3: Project Wiki & Documentation Settings -->
            <div class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-3">
              <div class="border-b border-slate-100 pb-3">
                <h2 class="text-sm font-semibold text-slate-900">Wiki Collection & Documentation Policy ({{ proj.name }})</h2>
                <p class="text-xs text-slate-500">
                  Controls for the automatic <code class="font-mono">{{ proj.name }}</code> collection in the Wiki section.
                </p>
              </div>

              <div class="divide-y divide-slate-100">
                <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div class="text-xs font-medium text-slate-800">Auto-Lock Published Runbook Pages</div>
                    <div class="text-[11px] text-slate-500">
                      Lock pages tagged as runbooks after publishing to prevent accidental edits.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    [attr.switch]="''"
                    role="switch"
                    aria-label="Toggle auto-lock published runbooks"
                    class="jynko-switch"
                    [checked]="pset.autoLockPublishedRunbooks"
                    [disabled]="!projectService.isAdmin()"
                    (change)="settingsService.updateActiveProjectSetting('autoLockPublishedRunbooks', $any($event.target).checked)"
                  />
                </label>

                <label class="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div class="text-xs font-medium text-slate-800">Record Immutable Version Snapshot on Every Save</div>
                    <div class="text-[11px] text-slate-500">
                      Store a full Markdown revision under <code class="font-mono">projects/{{ proj.id }}/pages/:pageId/versions</code>.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    [attr.switch]="''"
                    role="switch"
                    aria-label="Toggle record immutable version snapshot on every save"
                    class="jynko-switch"
                    [checked]="pset.createVersionOnEverySave"
                    [disabled]="!projectService.isAdmin()"
                    (change)="settingsService.updateActiveProjectSetting('createVersionOnEverySave', $any($event.target).checked)"
                  />
                </label>
              </div>
            </div>

            <!-- Card 3b: Scion AI Agents & Slash Commands -->
            <div
              class="bg-white border border-slate-200 rounded-lg p-5 shadow-card space-y-4"
              data-testid="scion-settings-card"
            >
              <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 class="text-sm font-semibold text-slate-900">Scion AI Agents &amp; Slash Commands</h2>
                  <p class="text-xs text-slate-500">
                    Dispatch Scion coding and review agents directly from work item comments
                    (<code class="font-mono">/implement</code>, <code class="font-mono">/review</code>,
                    <code class="font-mono">/fix</code>, <code class="font-mono">/plan</code>,
                    <code class="font-mono">/ask</code>, <code class="font-mono">/stop</code>).
                  </p>
                </div>
                @if (scionDefaults(); as sdef) {
                  <span
                    class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border"
                    [ngClass]="
                      sdef.configured
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    "
                  >
                    <span
                      class="w-1.5 h-1.5 rounded-full"
                      [ngClass]="sdef.configured ? 'bg-emerald-500' : 'bg-amber-500'"
                    ></span>
                    {{ sdef.configured ? 'Scion Hub connected' : 'Server env unconfigured' }}
                  </span>
                }
              </div>

              <label class="py-2 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-slate-800">Enable Scion Slash Commands</div>
                  <div class="text-[11px] text-slate-500">
                    Allow project members to trigger Scion agents from work item comments.
                  </div>
                </div>
                <input
                  type="checkbox"
                  name="scionEnabled"
                  [attr.switch]="''"
                  role="switch"
                  aria-label="Toggle Scion AI Agents"
                  class="jynko-switch"
                  [checked]="pset.scionEnabled"
                  [disabled]="!projectService.isAdmin()"
                  (change)="settingsService.updateActiveProjectSetting('scionEnabled', $any($event.target).checked)"
                />
              </label>

              <label class="py-2 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div class="text-xs font-medium text-[#111827]">Always use auto agent (--agent=auto)</div>
                  <div class="text-[11px] text-[#6B7280]">
                    Automatically pick the first available impl-{{ proj.key_prefix.toLowerCase() }}-* (or rev-{{ proj.key_prefix.toLowerCase() }}-* for /review) agent when no target agent is specified.
                  </div>
                </div>
                <input
                  type="checkbox"
                  name="scionAlwaysAuto"
                  data-testid="scion-always-auto-toggle"
                  [attr.switch]="''"
                  role="switch"
                  aria-label="Toggle always use auto Scion agent"
                  class="jynko-switch"
                  [checked]="pset.scionAlwaysAuto"
                  [disabled]="!projectService.isAdmin()"
                  (change)="settingsService.updateActiveProjectSetting('scionAlwaysAuto', $any($event.target).checked)"
                />
              </label>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div class="sm:col-span-2">
                  <label for="scion-repo-url" class="block text-xs font-medium text-slate-700 mb-1">
                    Default Git Repository URL
                  </label>
                  <div class="relative">
                    <input
                      #repoUrlInput
                      id="scion-repo-url"
                      type="url"
                      name="defaultGitRepoUrl"
                      aria-label="Default Git Repo URL"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="pset.defaultGitRepoUrl"
                      [disabled]="!projectService.isAdmin()"
                      (blur)="settingsService.updateActiveProjectSetting('defaultGitRepoUrl', $any($event.target).value.trim())"
                      placeholder="https://github.com/org/repo"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="repoUrlInput"
                      label="Copy default Git repository URL"
                      testId="settings-copy-repo-url"
                    ></app-copy-button>
                  </div>
                </div>

                <div>
                  <label for="scion-base-branch" class="block text-xs font-medium text-slate-700 mb-1">
                    Default Base Branch
                  </label>
                  <div class="relative">
                    <input
                      #baseBranchInput
                      id="scion-base-branch"
                      type="text"
                      name="defaultBaseBranch"
                      aria-label="Default Base Branch"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="pset.defaultBaseBranch"
                      [disabled]="!projectService.isAdmin()"
                      (blur)="settingsService.updateActiveProjectSetting('defaultBaseBranch', $any($event.target).value.trim() || 'dev')"
                      placeholder="dev"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="baseBranchInput"
                      label="Copy default base branch"
                      testId="settings-copy-base-branch"
                    ></app-copy-button>
                  </div>
                </div>

                <div>
                  <label for="scion-project-slug" class="block text-xs font-medium text-slate-700 mb-1">
                    Scion Project Slug
                  </label>
                  <div class="relative">
                    <input
                      #projectSlugInput
                      id="scion-project-slug"
                      type="text"
                      name="scionProjectSlug"
                      aria-label="Scion Project Slug"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="pset.scionProjectSlug"
                      [disabled]="!projectService.isAdmin()"
                      (blur)="settingsService.updateActiveProjectSetting('scionProjectSlug', $any($event.target).value.trim() || 'global')"
                      placeholder="global"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="projectSlugInput"
                      label="Copy Scion project slug"
                      testId="settings-copy-project-slug"
                    ></app-copy-button>
                  </div>
                </div>

                <div>
                  <label for="scion-template" class="block text-xs font-medium text-slate-700 mb-1">
                    Scion Agent Template
                  </label>
                  <div class="relative">
                    <input
                      #templateInput
                      id="scion-template"
                      type="text"
                      name="scionTemplate"
                      aria-label="Scion Template"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="pset.scionTemplate"
                      [disabled]="!projectService.isAdmin()"
                      (blur)="settingsService.updateActiveProjectSetting('scionTemplate', $any($event.target).value.trim() || 'jynko-dev')"
                      placeholder="jynko-dev"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="templateInput"
                      label="Copy Scion agent template"
                      testId="settings-copy-template"
                    ></app-copy-button>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-slate-700 mb-1">Implement Harness</label>
                    <app-dropdown
                      [options]="harnessOptions"
                      [value]="pset.implementHarness"
                      [disabled]="!projectService.isAdmin()"
                      (valueChange)="settingsService.updateActiveProjectSetting('implementHarness', $event)"
                      [fullWidth]="true"
                    ></app-dropdown>
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-slate-700 mb-1">Review Harness</label>
                    <app-dropdown
                      [options]="harnessOptions"
                      [value]="pset.reviewHarness"
                      [disabled]="!projectService.isAdmin()"
                      (valueChange)="settingsService.updateActiveProjectSetting('reviewHarness', $event)"
                      [fullWidth]="true"
                    ></app-dropdown>
                  </div>
                </div>

                <div>
                  <label for="scion-implement-model" class="block text-xs font-medium text-[#111827] mb-1">
                    Implement model
                  </label>
                  <div class="relative">
                    <input
                      #implementModelInput
                      id="scion-implement-model"
                      type="text"
                      name="implementModel"
                      aria-label="Implement model"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="pset.implementModel"
                      [disabled]="!projectService.isAdmin()"
                      (blur)="settingsService.updateActiveProjectSetting('implementModel', $any($event.target).value.trim())"
                      placeholder="Harness default (e.g. medium, claude-opus-5-5)"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono border border-[#D1D5DB] rounded-[4px] focus:outline-none focus:border-[#3B5BDB] disabled:bg-[#F9FAFB] disabled:text-[#6B7280]"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="implementModelInput"
                      label="Copy implement model"
                      testId="settings-copy-implement-model"
                    ></app-copy-button>
                  </div>
                </div>

                <div>
                  <label for="scion-review-model" class="block text-xs font-medium text-[#111827] mb-1">
                    Review model
                  </label>
                  <div class="relative">
                    <input
                      #reviewModelInput
                      id="scion-review-model"
                      type="text"
                      name="reviewModel"
                      aria-label="Review model"
                      autocorrect="off"
                      autocapitalize="none"
                      spellcheck="false"
                      [ngModel]="pset.reviewModel"
                      [disabled]="!projectService.isAdmin()"
                      (blur)="settingsService.updateActiveProjectSetting('reviewModel', $any($event.target).value.trim())"
                      placeholder="Harness default (e.g. large, Gemini 4 Argon (Medium))"
                      class="w-full px-3 pr-9 py-1.5 text-xs font-mono border border-[#D1D5DB] rounded-[4px] focus:outline-none focus:border-[#3B5BDB] disabled:bg-[#F9FAFB] disabled:text-[#6B7280]"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="reviewModelInput"
                      label="Copy review model"
                      testId="settings-copy-review-model"
                    ></app-copy-button>
                  </div>
                </div>

                <div class="sm:col-span-2 text-[11px] text-[#6B7280]">
                  Leave blank to use the harness or template default. Portable tiers:
                  <code class="font-mono text-[#111827]">small</code>,
                  <code class="font-mono text-[#111827]">medium</code>,
                  <code class="font-mono text-[#111827]">large</code>,
                  <code class="font-mono text-[#111827]">extra-large</code>, or pass any concrete model ID via
                  <code class="font-mono text-[#111827]">--model=&lt;value&gt;</code>. See
                  <code class="font-mono text-[#111827]">docs/SCION_SLASH_COMMANDS.md</code>.
                </div>
              </div>

              <!-- Placeholder Chips -->
              @if (scionDefaults()?.placeholders?.length) {
                <div class="rounded-md bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                  <div class="text-[11px] font-medium text-slate-700">
                    Click a placeholder chip to insert it into the active prompt template:
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    @for (ph of scionDefaults()?.placeholders ?? []; track ph.token) {
                      <button
                        type="button"
                        [disabled]="!projectService.isAdmin()"
                        [title]="ph.description"
                        (click)="insertPlaceholder(ph.token, pset)"
                        class="px-2 py-0.5 rounded-full bg-white border border-slate-200 hover:border-sky-300 hover:text-sky-700 text-[11px] font-mono text-slate-600 transition-colors disabled:opacity-50"
                      >
                        {{ ph.token }}
                      </button>
                    }
                  </div>
                </div>
              }

              <!-- Prompt Templates -->
              <div class="space-y-3 pt-1">
                <div>
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label for="scion-impl-prompt" class="text-xs font-medium text-slate-700">
                      Implement Prompt Template (<code class="font-mono">/implement</code>, <code class="font-mono">/plan</code>)
                    </label>
                    <div class="flex flex-wrap items-center gap-3 text-[11px]">
                      @let implementSame = projectPromptMatchesDefault(pset.implementPromptTemplate, 'implement');
                      <span
                        data-testid="prompt-default-status-implement"
                        [attr.data-matches-default]="implementSame ? 'true' : 'false'"
                        class="px-1.5 py-0.5 rounded border"
                        [ngClass]="implementSame ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'"
                      >
                        {{ implementSame ? 'Same as default' : 'Differs from default' }}
                      </span>
                      <button
                        type="button"
                        aria-label="Compare implement prompt template with default"
                        data-testid="compare-prompt-implement-btn"
                        (click)="openPromptCompare('implement')"
                        class="text-sky-700 hover:text-sky-800 hover:underline"
                      >
                        Compare with default
                      </button>
                      <button
                        type="button"
                        aria-label="Update implement prompt template from default"
                        data-testid="update-prompt-implement-btn"
                        [disabled]="!projectService.isAdmin() || implementSame"
                        (click)="openPromptUpdate('implement')"
                        class="text-sky-700 hover:text-sky-800 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        Update from default
                      </button>
                    </div>
                  </div>
                  <div class="relative">
                    <textarea
                      #implPromptInput
                      id="scion-impl-prompt"
                      name="implementPromptTemplate"
                      rows="5"
                      aria-label="Implement prompt template"
                      [ngModel]="effectivePrompt(pset.implementPromptTemplate, 'implement')"
                      [disabled]="!projectService.isAdmin()"
                      (focus)="activePromptField = 'implementPromptTemplate'"
                      (blur)="settingsService.updateActiveProjectSetting('implementPromptTemplate', $any($event.target).value)"
                      class="w-full px-3 pr-9 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    ></textarea>
                    <app-copy-button
                      class="absolute top-1.5 right-1.5 flex"
                      [source]="implPromptInput"
                      label="Copy implement prompt template"
                      testId="settings-copy-implement-prompt"
                    ></app-copy-button>
                  </div>
                </div>

                <div>
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label for="scion-review-prompt" class="text-xs font-medium text-slate-700">
                      Review Prompt Template (<code class="font-mono">/review</code>)
                    </label>
                    <div class="flex flex-wrap items-center gap-3 text-[11px]">
                      @let reviewSame = projectPromptMatchesDefault(pset.reviewPromptTemplate, 'review');
                      <span
                        data-testid="prompt-default-status-review"
                        [attr.data-matches-default]="reviewSame ? 'true' : 'false'"
                        class="px-1.5 py-0.5 rounded border"
                        [ngClass]="reviewSame ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'"
                      >
                        {{ reviewSame ? 'Same as default' : 'Differs from default' }}
                      </span>
                      <button
                        type="button"
                        aria-label="Compare review prompt template with default"
                        data-testid="compare-prompt-review-btn"
                        (click)="openPromptCompare('review')"
                        class="text-sky-700 hover:text-sky-800 hover:underline"
                      >
                        Compare with default
                      </button>
                      <button
                        type="button"
                        aria-label="Update review prompt template from default"
                        data-testid="update-prompt-review-btn"
                        [disabled]="!projectService.isAdmin() || reviewSame"
                        (click)="openPromptUpdate('review')"
                        class="text-sky-700 hover:text-sky-800 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        Update from default
                      </button>
                    </div>
                  </div>
                  <div class="relative">
                    <textarea
                      #reviewPromptInput
                      id="scion-review-prompt"
                      name="reviewPromptTemplate"
                      rows="5"
                      aria-label="Review prompt template"
                      [ngModel]="effectivePrompt(pset.reviewPromptTemplate, 'review')"
                      [disabled]="!projectService.isAdmin()"
                      (focus)="activePromptField = 'reviewPromptTemplate'"
                      (blur)="settingsService.updateActiveProjectSetting('reviewPromptTemplate', $any($event.target).value)"
                      class="w-full px-3 pr-9 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    ></textarea>
                    <app-copy-button
                      class="absolute top-1.5 right-1.5 flex"
                      [source]="reviewPromptInput"
                      label="Copy review prompt template"
                      testId="settings-copy-review-prompt"
                    ></app-copy-button>
                  </div>
                </div>

                <div>
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label for="scion-followup-prompt" class="text-xs font-medium text-slate-700">
                      Follow-up Prompt Template (<code class="font-mono">/fix</code>, <code class="font-mono">/ask</code>)
                    </label>
                    <div class="flex flex-wrap items-center gap-3 text-[11px]">
                      @let followupSame = projectPromptMatchesDefault(pset.followupPromptTemplate, 'followup');
                      <span
                        data-testid="prompt-default-status-followup"
                        [attr.data-matches-default]="followupSame ? 'true' : 'false'"
                        class="px-1.5 py-0.5 rounded border"
                        [ngClass]="followupSame ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'"
                      >
                        {{ followupSame ? 'Same as default' : 'Differs from default' }}
                      </span>
                      <button
                        type="button"
                        aria-label="Compare follow-up prompt template with default"
                        data-testid="compare-prompt-followup-btn"
                        (click)="openPromptCompare('followup')"
                        class="text-sky-700 hover:text-sky-800 hover:underline"
                      >
                        Compare with default
                      </button>
                      <button
                        type="button"
                        aria-label="Update follow-up prompt template from default"
                        data-testid="update-prompt-followup-btn"
                        [disabled]="!projectService.isAdmin() || followupSame"
                        (click)="openPromptUpdate('followup')"
                        class="text-sky-700 hover:text-sky-800 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        Update from default
                      </button>
                    </div>
                  </div>
                  <div class="relative">
                    <textarea
                      #followupPromptInput
                      id="scion-followup-prompt"
                      name="followupPromptTemplate"
                      rows="4"
                      aria-label="Follow-up prompt template"
                      [ngModel]="effectivePrompt(pset.followupPromptTemplate, 'followup')"
                      [disabled]="!projectService.isAdmin()"
                      (focus)="activePromptField = 'followupPromptTemplate'"
                      (blur)="settingsService.updateActiveProjectSetting('followupPromptTemplate', $any($event.target).value)"
                      class="w-full px-3 pr-9 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-300 disabled:bg-slate-50 disabled:text-slate-500"
                    ></textarea>
                    <app-copy-button
                      class="absolute top-1.5 right-1.5 flex"
                      [source]="followupPromptInput"
                      label="Copy follow-up prompt template"
                      testId="settings-copy-followup-prompt"
                    ></app-copy-button>
                  </div>
                </div>
              </div>
            </div>

            <!-- PLAN-26: compare a project prompt with the default / update it from the default -->
            <app-modal
              [isOpen]="comparePromptKind() !== null"
              [title]="'Compare ' + promptKindLabel(comparePromptKind()) + ' prompt with default'"
              maxWidth="max-w-3xl"
              (closed)="closePromptCompare()"
            >
              @if (comparePromptKind(); as cmpKind) {
                @let cmpDiff = promptDiff(pset, cmpKind);
                <div class="space-y-3" data-testid="prompt-compare-dialog">
                  <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                    <span class="inline-flex items-center gap-1">
                      <span class="w-3 h-3 rounded-sm bg-rose-100 border border-rose-200"></span> − Only in this project
                    </span>
                    <span class="inline-flex items-center gap-1">
                      <span class="w-3 h-3 rounded-sm bg-emerald-100 border border-emerald-200"></span> + Only in default
                    </span>
                    <span class="text-slate-400">
                      Default = your General settings prompt, or the built-in prompt when that is empty.
                    </span>
                  </div>
                  @if (projectPromptMatchesDefault(projectPromptValue(pset, cmpKind), cmpKind)) {
                    <div
                      data-testid="prompt-compare-identical"
                      class="px-2.5 py-1.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-700"
                    >
                      The project prompt is the same as the default.
                    </div>
                  }
                  <pre
                    data-testid="prompt-compare-diff"
                    class="max-h-[50vh] overflow-auto rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono leading-5 whitespace-pre-wrap break-words"
                  >@for (line of cmpDiff; track $index) {<div
                      class="px-2"
                      [attr.data-diff]="line.type"
                      [ngClass]="line.type === 'added' ? 'bg-emerald-50 text-emerald-800' : line.type === 'removed' ? 'bg-rose-50 text-rose-800' : 'text-slate-700'"
                    >{{ line.type === 'added' ? '+ ' : line.type === 'removed' ? '− ' : '  ' }}{{ line.text }}</div>}</pre>
                  <div class="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      (click)="closePromptCompare()"
                      class="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      data-testid="prompt-compare-update-btn"
                      aria-label="Update project prompt from default"
                      [disabled]="!projectService.isAdmin() || projectPromptMatchesDefault(projectPromptValue(pset, cmpKind), cmpKind)"
                      (click)="applyPromptFromDefault(cmpKind); closePromptCompare()"
                      class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:bg-sky-200 disabled:cursor-not-allowed text-white text-xs font-medium"
                    >
                      Update from default
                    </button>
                  </div>
                </div>
              }
            </app-modal>

            <app-confirm-dialog
              [isOpen]="updatePromptKind() !== null"
              [title]="'Update ' + promptKindLabel(updatePromptKind()) + ' prompt from default?'"
              message="This replaces the project's prompt template with the default prompt. Use Compare with default first to review the differences."
              confirmLabel="Update from default"
              busyLabel="Updating…"
              confirmAriaLabel="Confirm update prompt from default"
              testId="prompt-update-confirm-dialog"
              (confirmed)="confirmPromptUpdate()"
              (cancelled)="updatePromptKind.set(null)"
            ></app-confirm-dialog>

            <!-- Card 4: Per-Project RBAC Members & Roles -->
            <div class="bg-white border border-slate-200 rounded-lg shadow-card overflow-hidden">
              <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 class="text-xs font-semibold text-slate-900">
                    Per-Project RBAC Members ({{ proj.name }})
                  </h2>
                  <p class="text-[11px] text-slate-500">
                    Stored in <code class="font-mono">projects/{{ proj.id }}/members/{{ '{userId}' }}</code>
                  </p>
                </div>
              </div>

              <div class="divide-y divide-slate-200">
                @for (mem of projectService.members(); track mem.user_id) {
                  <div class="px-5 py-2.5 flex items-center justify-between text-xs">
                    <div class="min-w-0 flex-1 mr-3">
                      @if (projectService.isAdmin()) {
                        <div class="relative w-full max-w-xs -ml-1.5">
                          <input
                            #memberNameInput
                            type="text"
                            [ngModel]="mem.name"
                            [ngModelOptions]="{ updateOn: 'blur' }"
                            (ngModelChange)="onMemberNameChange(mem, $event, memberNameInput)"
                            (keydown.enter)="$any($event.target).blur()"
                            maxlength="100"
                            aria-label="Edit member display name"
                            [attr.data-member-email]="mem.email"
                            title="Click to edit display name"
                            class="w-full px-1.5 pr-9 py-0.5 font-medium text-slate-900 bg-transparent border border-transparent rounded-md hover:border-slate-200 focus:bg-white focus:border-slate-300 focus:outline-none"
                          />
                          <app-copy-button
                            class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                            [source]="memberNameInput"
                            label="Copy member display name"
                            testId="settings-copy-member-name"
                          ></app-copy-button>
                        </div>
                      } @else {
                        <div class="font-medium text-slate-900">{{ mem.name }}</div>
                      }
                      <div class="text-[11px] font-mono text-slate-400">{{ mem.email }}</div>
                    </div>
                    <div class="flex items-center gap-2.5">
                      <span
                        class="px-2 py-0.5 rounded-md border text-[11px] font-mono font-medium"
                        [ngClass]="
                          mem.role === 'ADMIN'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : mem.role === 'MEMBER'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        "
                      >
                        {{ mem.role }}
                      </span>

                      @if (projectService.isAdmin() && mem.user_id !== authService.currentUser().user_id) {
                        <button
                          type="button"
                          (click)="projectService.removeMember(mem.user_id)"
                          class="text-[11px] text-slate-400 hover:text-rose-600"
                        >
                          Remove
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>

              @if (projectService.isAdmin()) {
                <form
                  (ngSubmit)="addMember()"
                  class="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2"
                >
                  <div class="relative flex-1 min-w-[180px]">
                    <input
                      #memberEmailInput
                      type="email"
                      name="memberEmail"
                      [(ngModel)]="newMemberEmail"
                      required
                      placeholder="user@organization.com"
                      class="w-full px-2.5 pr-9 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="memberEmailInput"
                      label="Copy member email"
                      testId="settings-copy-member-email"
                    ></app-copy-button>
                  </div>
                  <div class="relative w-40">
                    <input
                      #newMemberNameInput
                      type="text"
                      name="memberName"
                      [(ngModel)]="newMemberName"
                      placeholder="Display Name"
                      class="w-full px-2.5 pr-9 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                    <app-copy-button
                      class="absolute top-1/2 right-1 -translate-y-1/2 flex"
                      [source]="newMemberNameInput"
                      label="Copy member display name"
                      testId="settings-copy-new-member-name"
                    ></app-copy-button>
                  </div>
                  <app-dropdown
                    [options]="roleOptions"
                    [value]="newMemberRole"
                    (valueChange)="onRoleChange($event)"
                    ariaLabel="Select member role"
                  ></app-dropdown>
                  <button
                    type="submit"
                    class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                  >
                    Assign Role
                  </button>
                </form>
              }
            </div>

            <!-- Card 5: Danger Zone — delete project (PLAN-13, ADMIN only) -->
            @if (projectService.isAdmin()) {
              <div
                data-testid="project-danger-zone-card"
                class="bg-white border border-rose-200 rounded-lg shadow-card overflow-hidden"
              >
                <div class="px-5 py-3.5 bg-rose-50 border-b border-rose-200">
                  <h2 class="text-xs font-semibold text-rose-800">Danger Zone</h2>
                  <p class="text-[11px] text-rose-700/80">Irreversible and destructive project actions</p>
                </div>
                <div class="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-xs font-medium text-slate-900">Delete this project</p>
                    <p class="text-[11px] text-slate-500">
                      Removes <strong>{{ proj.name }}</strong> and all its work items, cycles, epics, modules and pages for every member.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="delete-project-btn"
                    aria-label="Delete project"
                    (click)="openDeleteProjectDialog()"
                    class="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 text-white text-xs font-medium transition-colors shrink-0"
                  >
                    Delete project
                  </button>
                </div>
              </div>

              <app-modal
                [isOpen]="isDeleteProjectOpen()"
                title="Delete project"
                maxWidth="max-w-md"
                (closed)="closeDeleteProjectDialog()"
              >
                <form (ngSubmit)="confirmDeleteProject(proj)" class="space-y-3" data-testid="delete-project-dialog">
                  <p class="text-xs text-slate-600">
                    This will delete <strong class="text-slate-900">{{ proj.name }}</strong>
                    (<span class="font-mono">{{ proj.key_prefix }}</span>) for all members. To confirm, type the
                    project name below.
                  </p>
                  <input
                    type="text"
                    name="deleteProjectConfirm"
                    [(ngModel)]="deleteConfirmText"
                    aria-label="Type project name to confirm deletion"
                    [placeholder]="proj.name"
                    autocomplete="off"
                    class="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  @if (deleteProjectError()) {
                    <div role="alert" class="px-2.5 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {{ deleteProjectError() }}
                    </div>
                  }
                  <div class="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      (click)="closeDeleteProjectDialog()"
                      class="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="confirm-delete-project-btn"
                      aria-label="Confirm delete project"
                      [disabled]="deleteConfirmText.trim() !== proj.name || isDeletingProject()"
                      class="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 disabled:bg-rose-200 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors"
                    >
                      {{ isDeletingProject() ? 'Deleting…' : 'Delete project' }}
                    </button>
                  </div>
                </form>
              </app-modal>
            }
          </div>
        }
      }
    </div>
  `,
})
export class SettingsComponent {
  readonly settingsService = inject(SettingsService);
  readonly projectService = inject(ProjectService);
  readonly pageService = inject(PageService);
  readonly authService = inject(AuthService);
  readonly pwaService = inject(PwaService);
  private readonly router = inject(Router);

  readonly allStatuses = ALL_STATUSES;

  newMemberEmail = '';
  newMemberName = '';
  newMemberRole: ProjectRole = 'MEMBER';

  // PLAN-13: delete-project confirmation dialog state
  readonly isDeleteProjectOpen = signal<boolean>(false);
  readonly isDeletingProject = signal<boolean>(false);
  readonly deleteProjectError = signal<string>('');
  deleteConfirmText = '';

  openDeleteProjectDialog(): void {
    if (!this.projectService.isAdmin()) return;
    this.deleteConfirmText = '';
    this.deleteProjectError.set('');
    this.isDeleteProjectOpen.set(true);
  }

  closeDeleteProjectDialog(): void {
    if (this.isDeletingProject()) return;
    this.isDeleteProjectOpen.set(false);
    this.deleteConfirmText = '';
    this.deleteProjectError.set('');
  }

  async confirmDeleteProject(proj: Project): Promise<void> {
    if (!this.projectService.isAdmin() || this.isDeletingProject()) return;
    if (this.deleteConfirmText.trim() !== proj.name) return;
    this.isDeletingProject.set(true);
    this.deleteProjectError.set('');
    try {
      await this.projectService.deleteProject(proj.id);
      this.isDeletingProject.set(false);
      this.isDeleteProjectOpen.set(false);
      this.deleteConfirmText = '';
      this.settingsService.openGeneralSettings();
      await this.router.navigate(['/home']);
    } catch (err) {
      this.isDeletingProject.set(false);
      this.deleteProjectError.set(err instanceof Error ? err.message : 'Failed to delete project');
    }
  }

  readonly scionDefaults = signal<ScionDefaults | null>(null);
  activePromptField: 'implementPromptTemplate' | 'reviewPromptTemplate' | 'followupPromptTemplate' =
    'implementPromptTemplate';

  readonly harnessOptions: DropdownOption[] = [
    { value: 'claude', label: 'claude' },
    { value: 'antigravity', label: 'antigravity' },
  ];

  constructor() {
    this.settingsService.loadUserScionDefaults();
    effect(() => {
      const pid = this.projectService.activeProjectId();
      if (!pid) return;
      this.projectService.getScionDefaults(pid).subscribe({
        next: (d) => this.scionDefaults.set(d),
        error: () => {},
      });
    });
  }

  effectivePrompt(
    customValue: string,
    kind: 'implement' | 'review' | 'followup'
  ): string {
    if (customValue && customValue.trim().length > 0) {
      return customValue;
    }
    const d = this.scionDefaults();
    if (!d) return '';
    if (kind === 'implement') return d.implement_prompt_template;
    if (kind === 'review') return d.review_prompt_template;
    return d.followup_prompt_template;
  }

  // PLAN-26: compare / update project prompts against the default prompts.
  readonly comparePromptKind = signal<ScionPromptKind | null>(null);
  readonly updatePromptKind = signal<ScionPromptKind | null>(null);

  private static readonly PROMPT_SETTING_KEYS: Record<
    ScionPromptKind,
    'implementPromptTemplate' | 'reviewPromptTemplate' | 'followupPromptTemplate'
  > = {
    implement: 'implementPromptTemplate',
    review: 'reviewPromptTemplate',
    followup: 'followupPromptTemplate',
  };

  promptKindLabel(kind: ScionPromptKind | null): string {
    return kind === 'followup' ? 'follow-up' : (kind ?? '');
  }

  /** Default prompt: the user's General settings prompt, else the built-in prompt. */
  defaultPromptFor(kind: ScionPromptKind): string {
    const user = this.settingsService.userScionDefaults();
    return resolveDefaultPrompt(kind, user?.defaults, user?.builtin ?? this.scionDefaults());
  }

  projectPromptValue(
    pset: { implementPromptTemplate: string; reviewPromptTemplate: string; followupPromptTemplate: string },
    kind: ScionPromptKind
  ): string {
    return this.effectivePrompt(pset[SettingsComponent.PROMPT_SETTING_KEYS[kind]], kind);
  }

  projectPromptMatchesDefault(customValue: string, kind: ScionPromptKind): boolean {
    return !promptsDiffer(this.effectivePrompt(customValue, kind), this.defaultPromptFor(kind));
  }

  /** Diff lines from the project prompt (removed) to the default prompt (added). */
  promptDiff(
    pset: { implementPromptTemplate: string; reviewPromptTemplate: string; followupPromptTemplate: string },
    kind: ScionPromptKind
  ): DiffLine[] {
    return diffLines(this.projectPromptValue(pset, kind), this.defaultPromptFor(kind));
  }

  openPromptCompare(kind: ScionPromptKind): void {
    this.comparePromptKind.set(kind);
  }

  closePromptCompare(): void {
    this.comparePromptKind.set(null);
  }

  openPromptUpdate(kind: ScionPromptKind): void {
    if (!this.projectService.isAdmin()) return;
    this.updatePromptKind.set(kind);
  }

  confirmPromptUpdate(): void {
    const kind = this.updatePromptKind();
    this.updatePromptKind.set(null);
    if (kind) this.applyPromptFromDefault(kind);
  }

  applyPromptFromDefault(kind: ScionPromptKind): void {
    if (!this.projectService.isAdmin()) return;
    this.settingsService.updateActiveProjectSetting(
      SettingsComponent.PROMPT_SETTING_KEYS[kind],
      this.defaultPromptFor(kind)
    );
  }

  /** Saves a General settings default prompt; text equal to the built-in prompt is stored as "use built-in". */
  saveUserDefaultPrompt(kind: ScionPromptKind, value: string): void {
    const res = this.settingsService.userScionDefaults();
    if (!res) return;
    const key = (`${kind}_prompt_template`) as 'implement_prompt_template' | 'review_prompt_template' | 'followup_prompt_template';
    const next = promptsDiffer(value, res.builtin[key]) ? value : '';
    this.settingsService.updateUserScionDefault(key, next);
  }

  insertPlaceholder(token: string, pset: {
    implementPromptTemplate: string;
    reviewPromptTemplate: string;
    followupPromptTemplate: string;
  }): void {
    const field = this.activePromptField;
    const kind =
      field === 'implementPromptTemplate'
        ? 'implement'
        : field === 'reviewPromptTemplate'
          ? 'review'
          : 'followup';
    const current = this.effectivePrompt(pset[field], kind);
    const next = current ? `${current} ${token}` : token;
    this.settingsService.updateActiveProjectSetting(field, next);
  }

  readonly landingRouteOptions: DropdownOption[] = [
    { value: '/home', label: 'Home — All Projects Overview' },
    { value: '/my-work', label: 'My Work — Assigned Items' },
    { value: '/work-items', label: 'Work Items — Active Project' },
    { value: '/wiki', label: 'Wiki — Knowledge Base' },
  ];

  readonly workItemViewOptions: DropdownOption[] = [
    { value: 'LIST', label: 'List View' },
    { value: 'BOARD', label: 'Kanban Board' },
    { value: 'CALENDAR', label: 'Calendar View' },
    { value: 'TIMELINE', label: 'Timeline (Gantt)' },
    { value: 'SPREADSHEET', label: 'Spreadsheet Table' },
  ];

  readonly defaultStatusOptions: DropdownOption[] = [
    { value: 'BACKLOG', label: 'Backlog' },
    { value: 'TODO', label: 'Todo' },
    { value: 'IN_PROGRESS', label: 'In Progress' },
  ];

  readonly defaultPriorityOptions: DropdownOption[] = [
    { value: 'NONE', label: 'None' },
    { value: 'LOW', label: 'Low' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH', label: 'High' },
    { value: 'URGENT', label: 'Urgent' },
  ];

  readonly estimationScaleOptions: DropdownOption[] = [
    { value: 'FIBONACCI', label: 'Fibonacci (1, 2, 3, 5, 8, 13)' },
    { value: 'LINEAR', label: 'Linear (1 - 10 pts)' },
    { value: 'POWERS_OF_TWO', label: 'Powers of 2 (1, 2, 4, 8, 16)' },
  ];

  readonly cycleDurationOptions: DropdownOption[] = [
    { value: '1', label: '1 Week' },
    { value: '2', label: '2 Weeks' },
    { value: '3', label: '3 Weeks' },
    { value: '4', label: '4 Weeks' },
  ];

  readonly roleOptions: DropdownOption[] = [
    { value: 'ADMIN', label: 'ADMIN' },
    { value: 'MEMBER', label: 'MEMBER' },
    { value: 'VIEWER', label: 'VIEWER' },
  ];

  updateProjectField(projectId: string, field: 'name' | 'key_prefix' | 'description', value: string): void {
    this.projectService.updateProject(projectId, { [field]: value });
  }

  openProjectWikiCollection(proj: Project): void {
    this.pageService.navigateToProjectCollection(proj);
    this.router.navigate(['/wiki']);
  }

  onRoleChange(val: string): void {
    this.newMemberRole = val as ProjectRole;
  }

  onMemberNameChange(mem: ProjectMember, value: string, input: HTMLInputElement): void {
    const name = (value ?? '').trim();
    if (!name) {
      // Display name is required; revert an emptied field to the stored name.
      input.value = mem.name;
      return;
    }
    if (name !== value) input.value = name;
    this.projectService.updateMemberName(mem.user_id, name);
  }

  addMember(): void {
    const email = this.newMemberEmail.trim();
    if (!email) return;
    this.projectService.upsertMember(email, this.newMemberName.trim(), this.newMemberRole);
    this.newMemberEmail = '';
    this.newMemberName = '';
  }
}
