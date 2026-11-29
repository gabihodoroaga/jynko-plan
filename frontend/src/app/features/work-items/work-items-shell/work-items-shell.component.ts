import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WorkItemService } from '../../../core/services/work-item.service';
import { ProjectService } from '../../../core/services/project.service';
import { SettingsService } from '../../../core/services/settings.service';
import {
  ALL_PRIORITIES,
  ALL_STATUSES,
  WorkItemPriority,
  WorkItemStatus,
  WorkItemViewMode,
} from '../../../core/models/project.model';
import { WorkItemListComponent } from '../work-item-list/work-item-list.component';
import { WorkItemBoardComponent } from '../work-item-board/work-item-board.component';
import { WorkItemCalendarComponent } from '../work-item-calendar/work-item-calendar.component';
import { WorkItemTimelineComponent } from '../work-item-timeline/work-item-timeline.component';
import { WorkItemSpreadsheetComponent } from '../work-item-spreadsheet/work-item-spreadsheet.component';
import { WorkItemDetailDrawerComponent } from '../work-item-detail-drawer/work-item-detail-drawer.component';
import { DropdownComponent, DropdownOption } from '../../../shared/components/dropdown.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge.component';
import { RefreshButtonComponent } from '../../../shared/components/refresh-button.component';
import { ProjectBreadcrumbComponent } from '../../../shared/components/project-breadcrumb.component';
import { YokoIconComponent } from '../../../shared/icons/yoko-icon.component';
import { YokoIconName } from '../../../shared/icons/yoko-icons';

@Component({
  selector: 'app-work-items-shell',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    WorkItemListComponent,
    WorkItemBoardComponent,
    WorkItemCalendarComponent,
    WorkItemTimelineComponent,
    WorkItemSpreadsheetComponent,
    WorkItemDetailDrawerComponent,
    DropdownComponent,
    StatusBadgeComponent,
    ProjectBreadcrumbComponent,
    RefreshButtonComponent,
    YokoIconComponent,
  ],
  template: `
    <div class="flex flex-col w-full h-full bg-white">
      <!-- Project Top Bar: project breadcrumb + primary action -->
      <div
        data-testid="project-top-bar"
        class="project-bg px-3 sm:px-4 py-2 border-b border-[#ECEEF2] flex items-center justify-between gap-2"
      >
        <app-project-breadcrumb
          sectionLabel="Work items"
          [sectionRoute]="['/projects', projectService.activeProjectId(), 'work-items']"
        ></app-project-breadcrumb>
        <div class="flex items-center gap-2 shrink-0">
          <app-refresh-button
            label="Refresh work items"
            [refreshing]="refreshing()"
            (refresh)="refresh()"
          ></app-refresh-button>
          @if (projectService.canEdit()) {
            <button
              type="button"
              data-testid="page-primary-action-btn"
              (click)="workItemService.isQuickCreateOpen.set(true)"
              class="jynko-btn-primary jynko-btn-compact shrink-0"
            >
              <app-yoko-icon name="plus" [size]="16" />
              <span>Add work item</span>
            </button>
          }
        </div>
      </div>

      <!-- View Toolbar & Filter Bar -->
      <div
        data-testid="work-items-toolbar"
        class="min-h-[44px] px-3 sm:px-4 py-1.5 bg-white border-b border-[#D1D5DB] flex flex-wrap items-center justify-between gap-2"
      >
        <!-- Top Row on Mobile: 5 Segmented View Switcher Buttons + Mobile Actions -->
        <div class="flex items-center justify-between gap-2 w-full md:w-auto">
          <div class="jynko-segmented max-w-full overflow-x-auto">
            @for (v of views; track v.mode) {
              <button
                type="button"
                (click)="workItemService.activeView.set(v.mode)"
                [attr.aria-label]="'Switch to ' + v.label + ' view'"
                class="jynko-segmented-item shrink-0 whitespace-nowrap"
                [class.active]="workItemService.activeView() === v.mode"
              >
                <app-yoko-icon [name]="v.icon" [size]="16" />
                <span>{{ v.label }}</span>
              </button>
            }
          </div>

          <!-- Mobile Filter Toggle Button (< md) -->
          <button
            type="button"
            (click)="isMobileFiltersOpen.set(!isMobileFiltersOpen())"
            aria-label="Toggle mobile filters"
            [attr.aria-expanded]="isMobileFiltersOpen()"
            class="md:hidden min-h-[30px] inline-flex items-center gap-1.5 px-2.5 rounded-[4px] border text-xs font-medium shrink-0 transition-colors"
            [ngClass]="
              isMobileFiltersOpen() || hasActiveFilters()
                ? 'bg-[#EDF2FF] border-[#D0DCFF] text-[#2B4EC7]'
                : 'bg-white border-[#D1D5DB] text-[#111827] hover:bg-[#F9FAFB]'
            "
          >
            <app-yoko-icon name="tune" [size]="16" />
            <span>Filters</span>
          </button>
        </div>

        <!-- Multi-Attribute Styled Dropdown Filters & Board Columns Configurator -->
        <div class="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <div
            class="flex-wrap items-center gap-2"
            [ngClass]="isMobileFiltersOpen() ? 'flex w-full md:w-auto' : 'hidden md:flex'"
          >
          <!-- Configurable Kanban Board Columns Popover Trigger (shown in BOARD mode) -->
          @if (workItemService.activeView() === 'BOARD') {
            <div class="relative">
              <button
                type="button"
                (click)="isColumnsPopoverOpen.set(!isColumnsPopoverOpen())"
                aria-label="Configure Kanban board columns"
                class="min-h-[30px] inline-flex items-center gap-1.5 px-2.5 rounded-[4px] border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] transition-colors"
              >
                <app-yoko-icon name="presentation-board" [size]="16" class="text-[#4B5563]" />
                <span class="tabular-nums">Columns ({{ settingsService.visibleBoardStatuses().length }}/{{ allStatuses.length }})</span>
              </button>

              @if (isColumnsPopoverOpen()) {
                <div
                  role="dialog"
                  aria-label="Kanban Board Columns Configuration"
                  class="absolute left-0 mt-1.5 z-40 w-[calc(100vw-2rem)] max-w-72 rounded-[6px] bg-white border border-[#D1D5DB] p-3 space-y-2.5"
                >
                  <div class="flex items-center justify-between border-b border-[#ECEEF2] pb-2">
                    <div>
                      <div class="text-xs font-semibold text-[#111827]">Board status columns</div>
                      <div class="text-[11px] text-[#6B7280]">
                        Hide statuses you don't want on the board
                      </div>
                    </div>
                    <button
                      type="button"
                      (click)="isColumnsPopoverOpen.set(false)"
                      aria-label="Close board columns configuration"
                      class="p-1 rounded-[4px] text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] transition-colors"
                    >
                      <app-yoko-icon name="cross" [size]="16" />
                    </button>
                  </div>

                  <div class="space-y-1">
                    @for (st of allStatuses; track st.value) {
                      @let isVisible = settingsService.isBoardColumnVisible(st.value);
                      <div
                        class="flex items-center justify-between px-2 py-1.5 rounded-[4px] hover:bg-[#F9FAFB]"
                      >
                        <app-status-badge [status]="st.value"></app-status-badge>
                        <input
                          type="checkbox"
                          [attr.switch]="''"
                          [checked]="isVisible"
                          [disabled]="!projectService.isAdmin() || (isVisible && settingsService.visibleBoardStatuses().length <= 1)"
                          (change)="settingsService.toggleBoardColumn(st.value)"
                          [attr.aria-label]="'Toggle board column ' + st.label"
                          class="jynko-switch"
                        />
                      </div>
                    }
                  </div>

                  <div class="pt-2 border-t border-[#ECEEF2] flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      [disabled]="!projectService.isAdmin()"
                      (click)="settingsService.resetBoardColumnsToDefault()"
                      aria-label="Reset board columns to default"
                      class="text-[#4B5563] hover:text-[#111827] font-medium disabled:opacity-50"
                    >
                      Default (no cancelled)
                    </button>
                    <button
                      type="button"
                      [disabled]="!projectService.isAdmin()"
                      (click)="settingsService.showAllBoardColumns()"
                      aria-label="Show all board columns"
                      class="text-[#2B4EC7] hover:underline font-medium disabled:opacity-50"
                    >
                      Show all ({{ allStatuses.length }})
                    </button>
                  </div>
                </div>
              }
            </div>
          }

          <app-dropdown
            [options]="statusFilterOptions"
            [value]="workItemService.filter().status"
            (valueChange)="onStatusFilterChange($event)"
            size="sm"
            ariaLabel="Filter by Status"
          ></app-dropdown>

          <app-dropdown
            [options]="priorityFilterOptions"
            [value]="workItemService.filter().priority"
            (valueChange)="onPriorityFilterChange($event)"
            size="sm"
            ariaLabel="Filter by Priority"
          ></app-dropdown>

          <app-dropdown
            [options]="cycleFilterOptions()"
            [value]="workItemService.filter().cycle_id"
            (valueChange)="workItemService.updateFilter({ cycle_id: $event })"
            size="sm"
            ariaLabel="Filter by Cycle"
          ></app-dropdown>

          <app-dropdown
            [options]="moduleFilterOptions()"
            [value]="workItemService.filter().module_id"
            (valueChange)="workItemService.updateFilter({ module_id: $event })"
            size="sm"
            ariaLabel="Filter by Module"
          ></app-dropdown>

          <app-dropdown
            [options]="epicFilterOptions()"
            [value]="workItemService.filter().epic_id"
            (valueChange)="workItemService.updateFilter({ epic_id: $event })"
            size="sm"
            ariaLabel="Filter by Epic"
          ></app-dropdown>

          @if (hasActiveFilters()) {
            <button
              type="button"
              (click)="workItemService.resetFilters()"
              class="text-xs text-[#4B5563] hover:text-[#111827] px-2 py-1 rounded-[4px] hover:bg-[#F3F4F6] transition-colors"
            >
              Clear
            </button>
          }
          </div>
        </div>
      </div>

      <!-- Active View Canvas (Editorial Swiss pure #FFFFFF) -->
      <div data-testid="project-page-content" class="bg-white flex-1 min-h-0 p-3 sm:p-4 overflow-auto flex flex-col">
        @switch (workItemService.activeView()) {
          @case ('LIST') {
            <app-work-item-list></app-work-item-list>
          }
          @case ('BOARD') {
            <app-work-item-board class="flex-1 min-h-0"></app-work-item-board>
          }
          @case ('CALENDAR') {
            <app-work-item-calendar></app-work-item-calendar>
          }
          @case ('TIMELINE') {
            <app-work-item-timeline></app-work-item-timeline>
          }
          @case ('SPREADSHEET') {
            <app-work-item-spreadsheet></app-work-item-spreadsheet>
          }
        }
      </div>

      <!-- Slide-over Work Item Detail Drawer -->
      <app-work-item-detail-drawer></app-work-item-detail-drawer>
    </div>
  `,
})
export class WorkItemsShellComponent {
  readonly workItemService = inject(WorkItemService);
  readonly projectService = inject(ProjectService);
  readonly settingsService = inject(SettingsService);

  /** Number of in-flight page loads; drives the refresh button spinner (PLAN-12). */
  private readonly pendingLoads = signal<number>(0);
  readonly refreshing = computed<boolean>(() => this.pendingLoads() > 0);

  constructor() {
    // PLAN-12: fetch the latest work items from the server whenever this page is
    // opened or the active project changes, instead of relying on a one-off
    // project-wide preload.
    effect(
      () => {
        const projectId = this.projectService.activeProjectId();
        // Wait until the project list is known so route slugs resolve to IDs first.
        if (!this.projectService.hasProjects()) return;
        untracked(() => void this.loadPageData(projectId));
      },
      { allowSignalWrites: true }
    );
  }

  /** Re-fetches the current page's items without navigating away. */
  refresh(): void {
    void this.loadPageData(this.projectService.activeProjectId());
  }

  private async loadPageData(projectId: string): Promise<void> {
    if (!projectId) return;
    this.pendingLoads.update((n) => n + 1);
    try {
      await Promise.all([
        this.workItemService.loadItems(projectId),
        // Filter pickers only need the options once; the owning pages refresh them.
        this.projectService.ensurePlanningCollections(projectId),
      ]);
    } finally {
      this.pendingLoads.update((n) => Math.max(0, n - 1));
    }
  }

  readonly isColumnsPopoverOpen = signal<boolean>(false);
  readonly isMobileFiltersOpen = signal<boolean>(false);
  readonly allStatuses = ALL_STATUSES;

  readonly views: { mode: WorkItemViewMode; label: string; icon: YokoIconName }[] = [
    { mode: 'LIST', label: 'List', icon: 'bullet-list' },
    { mode: 'BOARD', label: 'Board', icon: 'presentation-board' },
    { mode: 'CALENDAR', label: 'Calendar', icon: 'calendar' },
    { mode: 'TIMELINE', label: 'Timeline', icon: 'clock' },
    { mode: 'SPREADSHEET', label: 'Spreadsheet', icon: 'sort' },
  ];

  readonly statusFilterOptions: DropdownOption[] = [
    { value: '', label: 'All Statuses' },
    ...ALL_STATUSES.map((s) => ({ value: s.value, label: s.label })),
  ];

  readonly priorityFilterOptions: DropdownOption[] = [
    { value: '', label: 'All Priorities' },
    ...ALL_PRIORITIES.map((p) => ({ value: p.value, label: p.label })),
  ];

  readonly cycleFilterOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'All Cycles' },
    ...this.projectService.cycles().map((c) => ({ value: c.id, label: c.name })),
  ]);

  readonly moduleFilterOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'All Modules' },
    ...this.projectService.modules().map((m) => ({ value: m.id, label: m.name })),
  ]);

  readonly epicFilterOptions = computed<DropdownOption[]>(() => [
    { value: '', label: 'All Epics' },
    ...this.projectService.epics().map((e) => ({ value: e.id, label: e.name })),
  ]);

  onStatusFilterChange(val: string): void {
    this.workItemService.updateFilter({ status: val as WorkItemStatus | '' });
  }

  onPriorityFilterChange(val: string): void {
    this.workItemService.updateFilter({ priority: val as WorkItemPriority | '' });
  }

  hasActiveFilters(): boolean {
    const f = this.workItemService.filter();
    return Boolean(
      f.status ||
        f.priority ||
        f.module_id ||
        f.epic_id ||
        f.cycle_id ||
        f.assignee_id ||
        f.label_id ||
        f.search
    );
  }
}
