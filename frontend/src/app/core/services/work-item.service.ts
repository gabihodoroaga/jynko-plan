import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiService } from './api.service';
import { ProjectService } from './project.service';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import {
  Comment,
  CreateCommentResponse,
  ItemAgentsStatus,
  SubWorkItem,
  WorkItem,
  WorkItemFilterState,
  WorkItemPriority,
  WorkItemStatus,
  WorkItemViewMode,
} from '../models/project.model';

@Injectable({
  providedIn: 'root',
})
export class WorkItemService {
  private readonly api = inject(ApiService);
  private readonly projectService = inject(ProjectService);
  private readonly authService = inject(AuthService);
  private readonly settingsService = inject(SettingsService);

  readonly activeView = signal<WorkItemViewMode>(this.initialViewMode());
  readonly isQuickCreateOpen = signal<boolean>(false);

  readonly filter = signal<WorkItemFilterState>({
    status: '',
    priority: '',
    module_id: '',
    epic_id: '',
    cycle_id: '',
    assignee_id: '',
    label_id: '',
    search: '',
  });

  readonly selectedItemId = signal<string | null>(null);

  readonly items = signal<WorkItem[]>([]);
  readonly subItemsByItem = signal<Record<string, SubWorkItem[]>>({});
  readonly commentsByItem = signal<Record<string, Comment[]>>({});
  /** Item IDs with a "Post comment" request in flight (PLAN-22); used to show the button's progress state. */
  readonly postingCommentItemIds = signal<ReadonlySet<string>>(new Set());

  /** True while a new comment on the item is being posted and the server has not replied yet. */
  isPostingComment(itemId: string): boolean {
    return this.postingCommentItemIds().has(itemId);
  }

  private setPostingComment(itemId: string, posting: boolean): void {
    this.postingCommentItemIds.update((cur) => {
      const next = new Set(cur);
      if (posting) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  }
  readonly itemAgentsByItem = signal<Record<string, ItemAgentsStatus>>({});
  private readonly updateSeqByItem = new Map<string, number>();
  private readonly loadedProjects = new Set<string>();
  private readonly inflightLoads = new Map<string, Promise<void>>();
  private readonly projectIdsKey = computed(() =>
    this.projectService
      .projects()
      .map((p) => p.id)
      .join(',')
  );

  constructor() {
    this.authService.registerSessionLifecycle({
      onReset: () => this.resetState(),
    });

    // PLAN-12: items are no longer fetched for every project up-front. Each page
    // requests the items it shows; here we only prune items of projects that
    // the user no longer has access to.
    effect(
      () => {
        const key = this.projectIdsKey();
        const ids = key ? key.split(',').filter(Boolean) : [];
        if (ids.length === 0) return;
        const currentSet = new Set(ids);
        for (const existing of Array.from(this.loadedProjects)) {
          if (!currentSet.has(existing)) this.loadedProjects.delete(existing);
        }
        untracked(() => {
          if (this.items().some((i) => !currentSet.has(i.project_id))) {
            this.items.update((prev) => prev.filter((i) => currentSet.has(i.project_id)));
          }
        });
      },
      { allowSignalWrites: true }
    );
  }

  resetState(): void {
    this.loadedProjects.clear();
    this.inflightLoads.clear();
    this.updateSeqByItem.clear();
    this.items.set([]);
    this.subItemsByItem.set({});
    this.commentsByItem.set({});
    this.selectedItemId.set(null);
    this.isQuickCreateOpen.set(false);
    this.clearProjectScopedFilters();
  }

  private initialViewMode(): WorkItemViewMode {
    const raw = this.settingsService.generalSettings().defaultWorkItemView;
    const valid: WorkItemViewMode[] = ['LIST', 'BOARD', 'CALENDAR', 'TIMELINE', 'SPREADSHEET'];
    return valid.includes(raw as WorkItemViewMode) ? (raw as WorkItemViewMode) : 'BOARD';
  }

  readonly filteredItems = computed<WorkItem[]>(() => {
    const f = this.filter();
    const projectId = this.projectService.activeProjectId();
    const q = f.search.trim().toLowerCase();

    return this.items().filter((item) => {
      if (item.project_id !== projectId) return false;
      if (f.status && item.status !== f.status) return false;
      if (f.priority && item.priority !== f.priority) return false;
      if (f.module_id && item.module_id !== f.module_id) return false;
      if (f.epic_id && item.epic_id !== f.epic_id) return false;
      if (f.cycle_id && item.cycle_id !== f.cycle_id) return false;
      if (f.assignee_id && item.assignee_id !== f.assignee_id) return false;
      if (f.label_id && !(item.label_ids || []).includes(f.label_id)) return false;
      if (q) {
        const hay = `${item.key} ${item.title} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  readonly selectedItem = computed<WorkItem | null>(() => {
    const id = this.selectedItemId();
    if (!id) return null;
    return this.items().find((i) => i.id === id) ?? null;
  });

  readonly myAssignedItems = computed<WorkItem[]>(() => {
    const user = this.authService.currentUser();
    const userId = user.user_id;
    const userEmail = (user.email || '').trim().toLowerCase();
    const q = this.filter().search.trim().toLowerCase();
    return this.items().filter((item) => {
      const assignee = item.assignee_id || '';
      const isMine =
        assignee === userId || (!!userEmail && assignee.trim().toLowerCase() === userEmail);
      if (!isMine) return false;
      if (q) {
        const hay = `${item.key} ${item.title} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  getItemsForProject(projectId: string): WorkItem[] {
    return this.items().filter((item) => item.project_id === projectId);
  }

  /** True once the work items of the project have been fetched at least once. */
  isProjectLoaded(projectId: string): boolean {
    return !!projectId && this.loadedProjects.has(projectId);
  }

  /** Always fetches the latest work items of a single project from the server. */
  loadItems(projectId: string): Promise<void> {
    if (!projectId || this.authService.isSignedOut()) return Promise.resolve();
    const inflight = this.inflightLoads.get(projectId);
    if (inflight) return inflight;
    const req = new Promise<void>((resolve) => {
      this.api.get<WorkItem[]>(`/projects/${projectId}/items`).subscribe({
        next: (res) => {
          const incoming = res ?? [];
          this.loadedProjects.add(projectId);
          this.items.update((prev) => [
            ...prev.filter((i) => i.project_id !== projectId),
            ...incoming,
          ]);
          resolve();
        },
        error: () => resolve(),
      });
    }).finally(() => this.inflightLoads.delete(projectId));
    this.inflightLoads.set(projectId, req);
    return req;
  }

  /** Fetches the project's work items only when they have not been loaded yet. */
  ensureItems(projectId: string): Promise<void> {
    if (this.isProjectLoaded(projectId)) return Promise.resolve();
    return this.loadItems(projectId);
  }

  /** Fetches items for every accessible project (cross-project Home / My Work views). */
  loadItemsForAllProjects(): Promise<void> {
    const ids = this.projectService.projects().map((p) => p.id);
    return Promise.all(ids.map((id) => this.loadItems(id))).then(() => undefined);
  }

  updateFilter(patch: Partial<WorkItemFilterState>): void {
    this.filter.update((curr) => ({ ...curr, ...patch }));
  }

  clearProjectScopedFilters(): void {
    this.filter.update((curr) => ({
      ...curr,
      module_id: '',
      epic_id: '',
      cycle_id: '',
      assignee_id: '',
      label_id: '',
    }));
  }

  resetFilters(): void {
    this.filter.set({
      status: '',
      priority: '',
      module_id: '',
      epic_id: '',
      cycle_id: '',
      assignee_id: '',
      label_id: '',
      search: '',
    });
  }

  private resolveProjectIdForItem(itemId: string): string {
    const found = this.items().find((i) => i.id === itemId);
    return found?.project_id || this.projectService.activeProjectId();
  }

  openItemDetail(itemId: string): void {
    this.selectedItemId.set(itemId);
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    // PLAN-12: always show the latest server version of the opened item.
    this.reloadItem(itemId, projectId);
    this.loadItemRelations(projectId, itemId);
    if (projectId === this.projectService.activeProjectId()) {
      // Drawer pickers (cycle / epic / module) need their options available.
      void this.projectService.ensurePlanningCollections(projectId);
    }
  }

  loadItemRelations(projectId: string, itemId: string): void {
    if (!projectId || !itemId) return;
    this.api.get<SubWorkItem[]>(`/projects/${projectId}/items/${itemId}/sub-items`).subscribe({
      next: (subs) => {
        this.subItemsByItem.update((m) => ({ ...m, [itemId]: subs ?? [] }));
      },
    });
    this.api.get<Comment[]>(`/projects/${projectId}/items/${itemId}/comments`).subscribe({
      next: (cmts) => {
        this.commentsByItem.update((m) => ({ ...m, [itemId]: cmts ?? [] }));
      },
    });
  }

  /**
   * PLAN-20: manual refresh of the open work item detail. Re-fetches the item itself,
   * its sub-items and comments, and its agent status. Resolves once the item, sub-items
   * and comments requests have settled (successfully or not).
   */
  refreshItemDetail(itemId: string, projectId?: string): Promise<void> {
    const pid = projectId || this.resolveProjectIdForItem(itemId);
    if (!pid || !itemId) return Promise.resolve();
    const settle = <T>(path: string, apply: (value: T) => void) =>
      new Promise<void>((resolve) => {
        this.api.get<T>(path).subscribe({
          next: (value) => {
            apply(value);
            resolve();
          },
          error: () => resolve(),
        });
      });
    this.loadItemAgents(itemId);
    return Promise.all([
      this.fetchItem(pid, itemId),
      settle<SubWorkItem[]>(`/projects/${pid}/items/${itemId}/sub-items`, (subs) =>
        this.subItemsByItem.update((m) => ({ ...m, [itemId]: subs ?? [] }))
      ),
      settle<Comment[]>(`/projects/${pid}/items/${itemId}/comments`, (cmts) =>
        this.commentsByItem.update((m) => ({ ...m, [itemId]: cmts ?? [] }))
      ),
    ]).then(() => undefined);
  }

  closeItemDetail(): void {
    this.selectedItemId.set(null);
  }

  createItem(input: {
    project_id?: string;
    title: string;
    description: string;
    status: WorkItemStatus;
    priority: WorkItemPriority;
    module_id?: string;
    epic_id?: string;
    cycle_id?: string;
    assignee_id?: string;
    label_ids?: string[];
    estimate?: number;
    start_date?: string;
    due_date?: string;
  }, opts?: {
    onSuccess?: (created: WorkItem) => void;
    onError?: (message: string) => void;
  }): void {
    const projectId = input.project_id || this.projectService.activeProjectId();
    if (!projectId) {
      opts?.onError?.('No active project selected.');
      return;
    }
    const payload = {
      ...input,
      start_date: input.start_date ? new Date(input.start_date).toISOString() : undefined,
      due_date: input.due_date ? new Date(input.due_date).toISOString() : undefined,
    };

    this.api.post<WorkItem>(`/projects/${projectId}/items`, payload).subscribe({
      next: (created) => {
        this.items.update((prev) => [created, ...prev]);
        this.projectService.projects.update((projs) =>
          projs.map((p) =>
            p.id === projectId
              ? { ...p, item_seq: Math.max(p.item_seq, created.sequence_id) }
              : p
          )
        );
        opts?.onSuccess?.(created);
      },
      error: (err) => {
        opts?.onError?.(err?.error?.error || 'Failed to create work item.');
      },
    });
  }

  updateItem(itemId: string, patch: Partial<WorkItem>): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;

    const current = this.items().find((i) => i.id === itemId);
    const apiPatch: Record<string, unknown> = { ...patch };
    const optimisticPatch: Partial<WorkItem> = { ...patch };

    if ('start_date' in patch) {
      if (!patch.start_date) {
        apiPatch['start_date'] = '';
        optimisticPatch.start_date = undefined;
      } else {
        const iso = patch.start_date.includes('T')
          ? patch.start_date
          : new Date(patch.start_date).toISOString();
        apiPatch['start_date'] = iso;
        optimisticPatch.start_date = iso;
      }
    }

    if ('due_date' in patch) {
      if (!patch.due_date) {
        apiPatch['due_date'] = '';
        optimisticPatch.due_date = undefined;
      } else {
        const iso = patch.due_date.includes('T')
          ? patch.due_date
          : new Date(patch.due_date).toISOString();
        apiPatch['due_date'] = iso;
        optimisticPatch.due_date = iso;
      }
    }

    if (current) {
      const hasChanges = (Object.keys(optimisticPatch) as (keyof WorkItem)[]).some(
        (key) => current[key] !== optimisticPatch[key]
      );
      if (!hasChanges) return;
    }

    const seq = (this.updateSeqByItem.get(itemId) ?? 0) + 1;
    this.updateSeqByItem.set(itemId, seq);

    // Optimistic update for responsive 60fps UI, confirmed by backend PATCH response
    this.items.update((list) =>
      list.map((it) =>
        it.id === itemId
          ? { ...it, ...optimisticPatch, updated_at: new Date().toISOString() }
          : it
      )
    );

    this.api.patch<WorkItem>(`/projects/${projectId}/items/${itemId}`, apiPatch).subscribe({
      next: (updated) => {
        if (this.updateSeqByItem.get(itemId) === seq) {
          this.items.update((list) => list.map((it) => (it.id === itemId ? updated : it)));
        }
      },
      error: () => {
        if (current && this.updateSeqByItem.get(itemId) === seq) {
          this.items.update((list) => list.map((it) => (it.id === itemId ? current : it)));
        }
      },
    });
  }

  toggleItemLabel(itemId: string, labelId: string): void {
    const current = this.items().find((i) => i.id === itemId);
    if (!current) return;
    const existing = current.label_ids ?? [];
    const nextIds = existing.includes(labelId)
      ? existing.filter((id) => id !== labelId)
      : [...existing, labelId];
    this.updateItem(itemId, { label_ids: nextIds });
  }

  /**
   * Permanently deletes a work item (with its sub-items, comments and attachments).
   * Resolves once the server confirms the deletion and local state is updated;
   * rejects if the request fails so callers can surface an error.
   */
  deleteItem(itemId: string): Promise<void> {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return Promise.reject(new Error('Unknown work item'));
    return new Promise<void>((resolve, reject) => {
      this.api.delete(`/projects/${projectId}/items/${itemId}`).subscribe({
        next: () => {
          this.items.update((list) => list.filter((i) => i.id !== itemId));
          if (this.selectedItemId() === itemId) {
            this.selectedItemId.set(null);
          }
          resolve();
        },
        error: (err) => reject(err),
      });
    });
  }

  addSubItem(itemId: string, title: string): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    this.api
      .post<SubWorkItem>(`/projects/${projectId}/items/${itemId}/sub-items`, {
        title,
        is_completed: false,
      })
      .subscribe({
        next: (sub) => {
          this.subItemsByItem.update((m) => ({
            ...m,
            [itemId]: [...(m[itemId] ?? []), sub],
          }));
          this.recalcSubCounts(itemId);
        },
      });
  }

  toggleSubItem(itemId: string, subItem: SubWorkItem): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    const nextCompleted = !subItem.is_completed;
    this.api
      .patch<SubWorkItem>(`/projects/${projectId}/items/${itemId}/sub-items/${subItem.id}`, {
        is_completed: nextCompleted,
      })
      .subscribe({
        next: (updated) => {
          this.subItemsByItem.update((m) => ({
            ...m,
            [itemId]: (m[itemId] ?? []).map((s) => (s.id === subItem.id ? updated : s)),
          }));
          this.recalcSubCounts(itemId);
        },
      });
  }

  deleteSubItem(itemId: string, subItemId: string): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    this.api
      .delete(`/projects/${projectId}/items/${itemId}/sub-items/${subItemId}`)
      .subscribe({
        next: () => {
          this.subItemsByItem.update((m) => ({
            ...m,
            [itemId]: (m[itemId] ?? []).filter((s) => s.id !== subItemId),
          }));
          this.recalcSubCounts(itemId);
        },
      });
  }

  loadItemAgents(itemId: string): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    this.api.get<ItemAgentsStatus>(`/projects/${projectId}/items/${itemId}/agents`).subscribe({
      next: (status) => {
        this.itemAgentsByItem.update((m) => ({ ...m, [itemId]: status }));
      },
      error: () => {},
    });
  }

  /** Re-fetches a single work item from the server and merges it into the cache. */
  reloadItem(itemId: string, projectId?: string): void {
    void this.fetchItem(projectId || this.resolveProjectIdForItem(itemId), itemId);
  }

  /**
   * Fetches a single work item (by internal ID or human key) from the server and
   * upserts it into the local cache. Resolves with the fetched item, or null when
   * it could not be loaded. Responses that arrive after a local optimistic edit
   * of the same item are discarded so in-flight edits are never clobbered.
   */
  fetchItem(projectId: string, itemIdOrKey: string): Promise<WorkItem | null> {
    if (!projectId || !itemIdOrKey || this.authService.isSignedOut()) {
      return Promise.resolve(null);
    }
    const known = this.items().find(
      (i) => i.project_id === projectId && (i.id === itemIdOrKey || i.key === itemIdOrKey)
    );
    const seqAtRequest = known ? this.updateSeqByItem.get(known.id) ?? 0 : 0;
    return new Promise<WorkItem | null>((resolve) => {
      this.api
        .get<WorkItem>(`/projects/${projectId}/items/${encodeURIComponent(itemIdOrKey)}`)
        .subscribe({
          next: (item) => {
            if (!item) {
              resolve(null);
              return;
            }
            if ((this.updateSeqByItem.get(item.id) ?? 0) === seqAtRequest) {
              this.upsertItem(item);
            }
            resolve(item);
          },
          error: () => resolve(null),
        });
    });
  }

  private upsertItem(item: WorkItem): void {
    this.items.update((list) => {
      const exists = list.some((it) => it.id === item.id);
      return exists ? list.map((it) => (it.id === item.id ? item : it)) : [item, ...list];
    });
  }

  addComment(
    itemId: string,
    body: string,
    options?: {
      targetAgentId?: string;
      onSuccess?: (res: CreateCommentResponse) => void;
      onError?: (errMsg: string) => void;
    }
  ): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    // PLAN-22: ignore repeated submits (double click, ⌘+Enter) until the server replies.
    if (this.isPostingComment(itemId)) return;
    this.setPostingComment(itemId, true);
    const payload: Record<string, string> = { body };
    if (options?.targetAgentId?.trim()) {
      payload['target_agent_id'] = options.targetAgentId.trim();
    }
    this.api
      .post<CreateCommentResponse>(`/projects/${projectId}/items/${itemId}/comments`, payload)
      .subscribe({
        next: (res) => {
          this.setPostingComment(itemId, false);
          const { dispatch_comment, dispatch, ...userComment } = res;
          const added: Comment[] = [userComment];
          if (dispatch_comment) {
            added.push(dispatch_comment);
          }
          this.commentsByItem.update((m) => ({
            ...m,
            [itemId]: [...(m[itemId] ?? []), ...added],
          }));
          if (dispatch) {
            this.reloadItem(itemId);
            this.loadItemAgents(itemId);
          }
          options?.onSuccess?.(res);
        },
        error: (err) => {
          this.setPostingComment(itemId, false);
          const msg = err?.error?.error || err?.message || 'Failed to post comment';
          options?.onError?.(msg);
        },
      });
  }

  updateComment(itemId: string, commentId: string, body: string): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    this.api
      .put<Comment>(`/projects/${projectId}/items/${itemId}/comments/${commentId}`, { body })
      .subscribe({
        next: (updated) => {
          this.commentsByItem.update((m) => {
            const list = (m[itemId] ?? []).map((c) => (c.id === commentId ? updated : c));
            return { ...m, [itemId]: list };
          });
        },
      });
  }

  deleteComment(itemId: string, commentId: string): void {
    const projectId = this.resolveProjectIdForItem(itemId);
    if (!projectId) return;
    this.api
      .delete<void>(`/projects/${projectId}/items/${itemId}/comments/${commentId}`)
      .subscribe({
        next: () => {
          this.commentsByItem.update((m) => {
            const list = (m[itemId] ?? []).filter((c) => c.id !== commentId);
            return { ...m, [itemId]: list };
          });
        },
      });
  }

  private recalcSubCounts(itemId: string): void {
    const subs = this.subItemsByItem()[itemId] ?? [];
    const total = subs.length;
    const done = subs.filter((s) => s.is_completed).length;
    this.items.update((list) =>
      list.map((i) =>
        i.id === itemId ? { ...i, sub_item_count: total, completed_sub_count: done } : i
      )
    );
  }
}
