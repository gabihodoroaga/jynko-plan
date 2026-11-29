import { Component, computed, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ProjectService } from '../../core/services/project.service';
import { WorkItemService } from '../../core/services/work-item.service';
import { PageService } from '../../core/services/page.service';
import { AuthService } from '../../core/services/auth.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge.component';
import { PriorityBadgeComponent } from '../../shared/components/priority-badge.component';
import { YokoIconComponent } from '../../shared/icons/yoko-icon.component';
import { Project } from '../../core/models/project.model';

interface ProjectOverviewCard {
  project: Project;
  total: number;
  todoCount: number;
  inProgressCount: number;
  inReviewCount: number;
  doneCount: number;
  progressPct: number;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, StatusBadgeComponent, PriorityBadgeComponent, YokoIconComponent],
  template: `
    <div class="w-full p-4 sm:p-6 space-y-6 bg-white min-h-full">
      <!-- Header -->
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-lg font-semibold text-[#111827]">
            Good morning, {{ authService.currentUser().name }}
          </h1>
          <p class="text-xs text-[#6B7280] mt-0.5">
            Overview across all <span class="font-mono tabular-nums font-medium text-[#111827]">{{ projectService.projects().length }}</span> projects you are a member of
          </p>
        </div>
      </div>

      <!-- Aggregate Cross-Project Stat Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div class="bg-[#F9FAFB] border border-[#ECEEF2] rounded-[4px] p-4">
          <div class="text-xs font-medium text-[#6B7280]">Active projects</div>
          <div class="text-2xl font-semibold text-[#111827] mt-1 font-mono tabular-nums">
            {{ projectService.projects().length }}
          </div>
        </div>
        <div class="bg-[#F9FAFB] border border-[#ECEEF2] rounded-[4px] p-4">
          <div class="text-xs font-medium text-[#6B7280]">Total work items</div>
          <div class="text-2xl font-semibold text-[#111827] mt-1 font-mono tabular-nums">
            {{ workItemService.items().length }}
          </div>
        </div>
        <div class="bg-[#F9FAFB] border border-[#ECEEF2] rounded-[4px] p-4">
          <div class="text-xs font-medium text-[#6B7280]">In progress</div>
          <div class="text-2xl font-semibold text-[#2B4EC7] mt-1 font-mono tabular-nums">
            {{ totalInProgressCount() }}
          </div>
        </div>
        <div class="bg-[#EDF2FF] border border-[#D0DCFF] rounded-[4px] p-4">
          <div class="text-xs font-medium text-[#2B4EC7]">Assigned to me</div>
          <div class="text-2xl font-semibold text-[#2B4EC7] mt-1 font-mono tabular-nums">
            {{ workItemService.myAssignedItems().length }}
          </div>
        </div>
      </div>

      <!-- All User Projects Overview Grid -->
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-xs font-semibold text-[#4B5563]">
            Your projects ({{ projectCards().length }})
          </h2>
          <a [routerLink]="['/projects', projectService.activeProjectId()]" class="text-xs font-medium text-[#2B4EC7] hover:underline">
            Manage projects →
          </a>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          @for (card of projectCards(); track card.project.id) {
            <div class="bg-white border border-[#D1D5DB] rounded-[4px] p-4 flex flex-col justify-between gap-4 hover:border-[#9CA3AF] transition-colors">
              <div class="space-y-2.5">
                <div class="flex items-start justify-between gap-3">
                  <div class="flex items-center gap-2.5">
                    <span class="w-8 h-8 rounded-[4px] bg-[#F3F4F6] border border-[#ECEEF2] text-[#4B5563] flex items-center justify-center shrink-0">
                      <app-yoko-icon name="folder" [size]="16" />
                    </span>
                    <div>
                      <div class="flex items-center gap-2">
                        <span class="text-sm font-semibold text-[#111827]">{{ card.project.name }}</span>
                        <span class="px-1.5 py-0.5 rounded-[3px] bg-[#F3F4F6] border border-[#ECEEF2] font-mono tabular-nums text-[11px] font-medium text-[#4B5563]">
                          {{ card.project.key_prefix }}
                        </span>
                      </div>
                      <div class="text-[11px] text-[#6B7280] font-mono tabular-nums">
                        {{ card.project.member_ids.length }} members · {{ card.total }} work items
                      </div>
                    </div>
                  </div>

                  <span class="px-2 py-0.5 rounded-[3px] bg-[#EBFBEE] border border-[#C7EFCF] text-[#2B8A3E] font-mono tabular-nums text-[11px] font-medium">
                    {{ card.progressPct }}% done
                  </span>
                </div>

                <p class="text-xs text-[#4B5563] line-clamp-2">
                  {{ card.project.description }}
                </p>

                <!-- Progress Bar -->
                <div class="w-full h-[3px] bg-[#F3F4F6] rounded-[3px] overflow-hidden">
                  <div
                    class="h-full bg-[#3B5BDB] transition-all"
                    [style.width.%]="card.progressPct"
                  ></div>
                </div>

                <!-- Status Breakdown Pills -->
                <div class="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  <span class="px-2 py-0.5 rounded-[3px] bg-[#F3F4F6] text-[#4B5563] font-mono tabular-nums">
                    Open: {{ card.todoCount }}
                  </span>
                  <span class="px-2 py-0.5 rounded-[3px] bg-[#EDF2FF] text-[#2B4EC7] border border-[#D0DCFF] font-mono tabular-nums">
                    In progress: {{ card.inProgressCount }}
                  </span>
                  <span class="px-2 py-0.5 rounded-[3px] bg-[#FFF9DB] text-[#8C5A00] border border-[#F3DF99] font-mono tabular-nums">
                    In review: {{ card.inReviewCount }}
                  </span>
                  <span class="px-2 py-0.5 rounded-[3px] bg-[#EBFBEE] text-[#2B8A3E] border border-[#C7EFCF] font-mono tabular-nums">
                    Done: {{ card.doneCount }}
                  </span>
                </div>
              </div>

              <!-- Quick Navigation Footer -->
              <div class="pt-3 border-t border-[#ECEEF2] flex items-center justify-between text-xs">
                <button
                  type="button"
                  (click)="openProjectWorkItems(card.project.id)"
                  class="font-medium text-[#2B4EC7] hover:underline"
                >
                  Open work items →
                </button>
                <div class="flex items-center gap-3">
                  <button
                    type="button"
                    (click)="openProjectPages(card.project)"
                    class="text-[#4B5563] hover:text-[#2B4EC7]"
                  >
                    Project pages
                  </button>
                  <button
                    type="button"
                    (click)="openProjectOverview(card.project.id)"
                    class="text-[#4B5563] hover:text-[#111827]"
                  >
                    Overview
                  </button>
                </div>
              </div>
            </div>
          }
        </div>
      </div>

      <!-- Recent Activity Across All Projects -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="lg:col-span-2 bg-white border border-slate-200 rounded-lg shadow-card overflow-hidden">
          <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
            <h2 class="text-xs font-semibold text-slate-900">Recent Work Items Across All Projects</h2>
            <a routerLink="/my-work" class="text-[11px] font-medium text-sky-600 hover:underline">
              My Work →
            </a>
          </div>
          <div class="divide-y divide-slate-200">
            @for (item of workItemService.items().slice(0, 6); track item.id) {
              <div class="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 hover:bg-slate-50">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-medium text-slate-600 shrink-0">
                    {{ getProjectName(item.project_id) }}
                  </span>
                  <span class="font-mono text-[11px] text-slate-400 shrink-0">{{ item.key }}</span>
                  <span class="text-xs font-medium text-slate-900 truncate">{{ item.title }}</span>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <app-priority-badge [priority]="item.priority"></app-priority-badge>
                  <app-status-badge [status]="item.status"></app-status-badge>
                </div>
              </div>
            }
          </div>
        </div>

        <div class="bg-white border border-slate-200 rounded-lg shadow-card overflow-hidden">
          <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
            <h2 class="text-xs font-semibold text-slate-900">Knowledge Base Pages</h2>
            <a routerLink="/wiki" class="text-[11px] font-medium text-sky-600 hover:underline">
              Open Wiki →
            </a>
          </div>
          <div class="divide-y divide-slate-200">
            @for (page of pageService.pages(); track page.id) {
              <a
                routerLink="/wiki"
                (click)="pageService.selectPage(page.id)"
                class="block px-4 py-3 hover:bg-slate-50 transition-colors"
              >
                <div class="text-xs font-medium text-slate-900">{{ page.title }}</div>
                <div class="text-[11px] text-slate-400 font-mono mt-0.5">
                  {{ pageService.getCollectionName(page.collection_id) }} · Updated {{ page.updated_at | date: 'MMM d' }}
                </div>
              </a>
            }
          </div>
        </div>
      </div>
    </div>
  `,
})
export class HomeComponent {
  readonly projectService = inject(ProjectService);
  readonly workItemService = inject(WorkItemService);
  readonly pageService = inject(PageService);
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    // PLAN-12: work items are no longer preloaded for every project on startup;
    // this cross-project view fetches the latest items of each project when opened.
    effect(
      () => {
        if (!this.projectService.hasProjects()) return;
        untracked(() => void this.workItemService.loadItemsForAllProjects());
      },
      { allowSignalWrites: true }
    );
  }

  readonly totalInProgressCount = computed(
    () => this.workItemService.items().filter((i) => i.status === 'IN_PROGRESS').length
  );

  readonly projectCards = computed<ProjectOverviewCard[]>(() => {
    const allItems = this.workItemService.items();
    return this.projectService.projects().map((project) => {
      const items = allItems.filter((i) => i.project_id === project.id);
      const total = items.length;
      const doneCount = items.filter((i) => i.status === 'DONE').length;
      const inProgressCount = items.filter((i) => i.status === 'IN_PROGRESS').length;
      const inReviewCount = items.filter((i) => i.status === 'IN_REVIEW').length;
      const todoCount = items.filter((i) => i.status === 'TODO' || i.status === 'BACKLOG').length;
      const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

      return {
        project,
        total,
        todoCount,
        inProgressCount,
        inReviewCount,
        doneCount,
        progressPct,
      };
    });
  });

  getProjectName(projectId: string): string {
    return this.projectService.getProjectById(projectId)?.name ?? projectId;
  }

  openProjectWorkItems(projectId: string): void {
    this.projectService.selectProject(projectId);
    this.workItemService.resetFilters();
    this.router.navigate(['/projects', projectId, 'work-items']);
  }

  openProjectOverview(projectId: string): void {
    this.projectService.selectProject(projectId);
    this.router.navigate(['/projects', projectId]);
  }

  openProjectPages(project: Project): void {
    this.projectService.selectProject(project.id);
    this.pageService.navigateToProjectCollection(project);
    this.router.navigate(['/wiki']);
  }
}
