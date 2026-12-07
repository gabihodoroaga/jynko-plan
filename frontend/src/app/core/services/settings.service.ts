import { Injectable, computed, inject, signal } from '@angular/core';
import { ProjectService } from './project.service';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import {
  ALL_STATUSES,
  ProjectSettingsModel,
  UserScionDefaults,
  UserScionDefaultsResponse,
  WorkItemStatus,
} from '../models/project.model';
import {
  PROJECT_BACKGROUND_COLORS,
  ProjectBackgroundColorKey,
  ProjectBackgroundColorOption,
  getProjectBackgroundColor,
} from '../models/project-colors';

export const DEFAULT_VISIBLE_BOARD_COLUMNS: WorkItemStatus[] = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
];

export interface GeneralAppSettings {
  instanceName: string;
  defaultLandingRoute: string;
  defaultWorkItemView: string;
  compactTableRows: boolean;
  showSubItemProgressOnCards: boolean;
  enableKeyboardShortcuts: boolean;
  dailyMorningDigest: boolean;
  notifyOnAssignment: boolean;
  notifyOnWikiUnlock: boolean;
  pwaAutoUpdate: boolean;
  pwaShowInstallAction: boolean;
  pwaOfflineBanner: boolean;
}

export interface ProjectSpecificSettings {
  projectId: string;
  defaultNewItemStatus: string;
  defaultNewItemPriority: string;
  estimationScale: string;
  cycleDurationWeeks: string;
  visibleBoardColumns: WorkItemStatus[];
  autoAssignToLead: boolean;
  autoRolloverUnfinishedCycleItems: boolean;
  requireEstimateBeforeInProgress: boolean;
  autoLockPublishedRunbooks: boolean;
  createVersionOnEverySave: boolean;
  backgroundColor: ProjectBackgroundColorKey;
  scionEnabled: boolean;
  scionAlwaysAuto: boolean;
  defaultGitRepoUrl: string;
  defaultBaseBranch: string;
  scionProjectSlug: string;
  scionTemplate: string;
  implementHarness: string;
  reviewHarness: string;
  implementModel: string;
  reviewModel: string;
  implementPromptTemplate: string;
  reviewPromptTemplate: string;
  followupPromptTemplate: string;
}

export const DEFAULT_PROJECT_SETTINGS = (projectId: string): ProjectSpecificSettings => ({
  projectId,
  defaultNewItemStatus: 'TODO',
  defaultNewItemPriority: 'MEDIUM',
  estimationScale: 'FIBONACCI',
  cycleDurationWeeks: '2',
  visibleBoardColumns: [...DEFAULT_VISIBLE_BOARD_COLUMNS],
  autoAssignToLead: false,
  autoRolloverUnfinishedCycleItems: true,
  requireEstimateBeforeInProgress: false,
  autoLockPublishedRunbooks: false,
  createVersionOnEverySave: true,
  backgroundColor: 'DEFAULT',
  scionEnabled: false,
  scionAlwaysAuto: false,
  defaultGitRepoUrl: '',
  defaultBaseBranch: 'dev',
  scionProjectSlug: 'global',
  scionTemplate: 'jynko-dev',
  implementHarness: 'claude',
  reviewHarness: 'antigravity',
  implementModel: '',
  reviewModel: '',
  implementPromptTemplate: '',
  reviewPromptTemplate: '',
  followupPromptTemplate: '',
});

export function toModelSettings(s: ProjectSpecificSettings): ProjectSettingsModel {
  return {
    default_new_item_status: s.defaultNewItemStatus,
    default_new_item_priority: s.defaultNewItemPriority,
    estimation_scale: s.estimationScale,
    cycle_duration_weeks: s.cycleDurationWeeks,
    visible_board_columns: s.visibleBoardColumns,
    auto_assign_to_lead: s.autoAssignToLead,
    auto_rollover_unfinished_cycle_items: s.autoRolloverUnfinishedCycleItems,
    require_estimate_before_in_progress: s.requireEstimateBeforeInProgress,
    auto_lock_published_runbooks: s.autoLockPublishedRunbooks,
    create_version_on_every_save: s.createVersionOnEverySave,
    background_color: s.backgroundColor,
    scion_enabled: s.scionEnabled,
    scion_always_auto: s.scionAlwaysAuto,
    default_git_repo_url: s.defaultGitRepoUrl,
    default_base_branch: s.defaultBaseBranch,
    scion_project_slug: s.scionProjectSlug,
    scion_template: s.scionTemplate,
    implement_harness: s.implementHarness,
    review_harness: s.reviewHarness,
    implement_model: s.implementModel,
    review_model: s.reviewModel,
    implement_prompt_template: s.implementPromptTemplate,
    review_prompt_template: s.reviewPromptTemplate,
    followup_prompt_template: s.followupPromptTemplate,
  };
}

export function fromModelSettings(projectId: string, m?: ProjectSettingsModel): ProjectSpecificSettings {
  const d = DEFAULT_PROJECT_SETTINGS(projectId);
  if (!m) return d;
  return {
    projectId,
    defaultNewItemStatus: m.default_new_item_status || d.defaultNewItemStatus,
    defaultNewItemPriority: m.default_new_item_priority || d.defaultNewItemPriority,
    estimationScale: m.estimation_scale || d.estimationScale,
    cycleDurationWeeks: m.cycle_duration_weeks || d.cycleDurationWeeks,
    visibleBoardColumns:
      m.visible_board_columns && m.visible_board_columns.length > 0
        ? m.visible_board_columns
        : d.visibleBoardColumns,
    autoAssignToLead: m.auto_assign_to_lead ?? d.autoAssignToLead,
    autoRolloverUnfinishedCycleItems:
      m.auto_rollover_unfinished_cycle_items ?? d.autoRolloverUnfinishedCycleItems,
    requireEstimateBeforeInProgress:
      m.require_estimate_before_in_progress ?? d.requireEstimateBeforeInProgress,
    autoLockPublishedRunbooks: m.auto_lock_published_runbooks ?? d.autoLockPublishedRunbooks,
    createVersionOnEverySave: m.create_version_on_every_save ?? d.createVersionOnEverySave,
    backgroundColor: getProjectBackgroundColor(m.background_color).key,
    scionEnabled: m.scion_enabled ?? d.scionEnabled,
    scionAlwaysAuto: m.scion_always_auto ?? d.scionAlwaysAuto,
    defaultGitRepoUrl: m.default_git_repo_url ?? d.defaultGitRepoUrl,
    defaultBaseBranch: m.default_base_branch || d.defaultBaseBranch,
    scionProjectSlug: m.scion_project_slug || d.scionProjectSlug,
    scionTemplate: m.scion_template || d.scionTemplate,
    implementHarness: m.implement_harness || d.implementHarness,
    reviewHarness: m.review_harness || d.reviewHarness,
    implementModel: m.implement_model ?? d.implementModel,
    reviewModel: m.review_model ?? d.reviewModel,
    implementPromptTemplate: m.implement_prompt_template ?? d.implementPromptTemplate,
    reviewPromptTemplate: m.review_prompt_template ?? d.reviewPromptTemplate,
    followupPromptTemplate: m.followup_prompt_template ?? d.followupPromptTemplate,
  };
}

const LOCAL_STORAGE_GENERAL_KEY = 'jynko_general_settings';

function loadInitialGeneralSettings(): GeneralAppSettings {
  const defaults: GeneralAppSettings = {
    instanceName: 'Jynko Engineering',
    defaultLandingRoute: '/home',
    defaultWorkItemView: 'BOARD',
    compactTableRows: true,
    showSubItemProgressOnCards: true,
    enableKeyboardShortcuts: true,
    dailyMorningDigest: true,
    notifyOnAssignment: true,
    notifyOnWikiUnlock: false,
    pwaAutoUpdate: true,
    pwaShowInstallAction: true,
    pwaOfflineBanner: true,
  };
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_GENERAL_KEY);
    if (raw) {
      return { ...defaults, ...JSON.parse(raw) };
    }
  } catch {}
  return defaults;
}

@Injectable({
  providedIn: 'root',
})
export class SettingsService {
  private readonly projectService = inject(ProjectService);
  private readonly api = inject(ApiService);
  private readonly authService = inject(AuthService);

  /** The current user's default Scion options for new projects, plus built-in prompts (PLAN-26). */
  readonly userScionDefaults = signal<UserScionDefaultsResponse | null>(null);
  readonly userScionDefaultsError = signal<string>('');
  private userScionDefaultsRequested = false;
  /** Bumped on every session reset so responses for a previous user are ignored. */
  private userScionDefaultsSession = 0;

  constructor() {
    // Clear per-user defaults when the signed-in user changes (e.g. dev-mode account switching)
    // and reload them for the new user if they were in use.
    this.authService.registerSessionLifecycle({
      onReset: () => this.resetUserScionDefaults(),
      onReload: () => {
        if (this.reloadUserScionDefaultsOnSession) {
          this.reloadUserScionDefaultsOnSession = false;
          this.loadUserScionDefaults();
        }
      },
    });
  }

  private reloadUserScionDefaultsOnSession = false;

  resetUserScionDefaults(): void {
    this.reloadUserScionDefaultsOnSession = this.userScionDefaultsRequested;
    this.userScionDefaultsSession++;
    this.userScionDefaultsRequested = false;
    this.userScionDefaults.set(null);
    this.userScionDefaultsError.set('');
  }

  loadUserScionDefaults(force = false): void {
    if (this.userScionDefaultsRequested && !force) return;
    this.userScionDefaultsRequested = true;
    const session = this.userScionDefaultsSession;
    this.api.get<UserScionDefaultsResponse>('/settings/scion-defaults').subscribe({
      next: (res) => {
        if (session !== this.userScionDefaultsSession) return;
        this.userScionDefaults.set(res);
        this.userScionDefaultsError.set('');
      },
      error: () => {
        if (session !== this.userScionDefaultsSession) return;
        this.userScionDefaultsRequested = false;
        this.userScionDefaultsError.set('Failed to load default Scion options');
      },
    });
  }

  updateUserScionDefault<K extends keyof UserScionDefaults>(key: K, value: UserScionDefaults[K]): void {
    const current = this.userScionDefaults();
    if (!current) return;
    if (current.defaults[key] === value) return;
    const nextDefaults: UserScionDefaults = { ...current.defaults, [key]: value };
    this.userScionDefaults.set({ ...current, defaults: nextDefaults });
    const session = this.userScionDefaultsSession;
    this.api.put<UserScionDefaultsResponse>('/settings/scion-defaults', nextDefaults).subscribe({
      next: (res) => {
        if (session !== this.userScionDefaultsSession) return;
        this.userScionDefaults.set(res);
        this.userScionDefaultsError.set('');
      },
      error: () => {
        if (session !== this.userScionDefaultsSession) return;
        this.userScionDefaults.set(current);
        this.userScionDefaultsError.set('Failed to save default Scion options');
      },
    });
  }

  readonly activeScope = signal<'GENERAL' | 'PROJECT'>('GENERAL');
  readonly isMobileMenuOpen = signal<boolean>(false);

  toggleMobileMenu(): void {
    this.isMobileMenuOpen.update((v) => !v);
  }

  closeMobileMenu(): void {
    this.isMobileMenuOpen.set(false);
  }

  readonly generalSettings = signal<GeneralAppSettings>(loadInitialGeneralSettings());

  readonly projectSettingsByProject = signal<Record<string, ProjectSpecificSettings>>({});

  readonly activeProjectSettings = computed<ProjectSpecificSettings>(() => {
    const project = this.projectService.activeProject();
    if (!project) {
      const pid = this.projectService.activeProjectId();
      return this.projectSettingsByProject()[pid] ?? DEFAULT_PROJECT_SETTINGS(pid);
    }
    const local = this.projectSettingsByProject()[project.id];
    if (local) {
      return local;
    }
    return fromModelSettings(project.id, project.settings);
  });

  /** Resolved background colour option for the active project (PLAN-4). */
  readonly activeProjectBackground = computed<ProjectBackgroundColorOption>(() =>
    getProjectBackgroundColor(this.activeProjectSettings().backgroundColor)
  );

  /** Background colour option for any project (used e.g. for sidebar colour dots). */
  projectBackground(projectId: string): ProjectBackgroundColorOption {
    const local = this.projectSettingsByProject()[projectId];
    if (local) return getProjectBackgroundColor(local.backgroundColor);
    const proj = this.projectService.projects().find((p) => p.id === projectId);
    return getProjectBackgroundColor(proj?.settings?.background_color);
  }

  readonly projectBackgroundColors = PROJECT_BACKGROUND_COLORS;

  readonly visibleBoardStatuses = computed<WorkItemStatus[]>(() => {
    return this.activeProjectSettings().visibleBoardColumns;
  });

  isBoardColumnVisible(status: WorkItemStatus): boolean {
    return this.visibleBoardStatuses().includes(status);
  }

  toggleBoardColumn(status: WorkItemStatus): void {
    const current = this.visibleBoardStatuses();
    let next: WorkItemStatus[];
    if (current.includes(status)) {
      if (current.length <= 1) {
        return; // Keep at least 1 column visible on the board
      }
      next = current.filter((s) => s !== status);
    } else {
      const targetSet = new Set([...current, status]);
      next = ALL_STATUSES.map((s) => s.value).filter((s) => targetSet.has(s));
    }
    this.updateActiveProjectSetting('visibleBoardColumns', next);
  }

  showAllBoardColumns(): void {
    this.updateActiveProjectSetting(
      'visibleBoardColumns',
      ALL_STATUSES.map((s) => s.value)
    );
  }

  resetBoardColumnsToDefault(): void {
    this.updateActiveProjectSetting('visibleBoardColumns', [...DEFAULT_VISIBLE_BOARD_COLUMNS]);
  }

  openGeneralSettings(): void {
    this.activeScope.set('GENERAL');
  }

  openProjectSettings(projectId?: string): void {
    if (projectId && projectId !== this.projectService.activeProjectId()) {
      this.projectService.selectProject(projectId);
    }
    this.activeScope.set('PROJECT');
  }

  updateGeneral<K extends keyof GeneralAppSettings>(key: K, value: GeneralAppSettings[K]): void {
    this.generalSettings.update((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(LOCAL_STORAGE_GENERAL_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  updateActiveProjectSetting<K extends keyof ProjectSpecificSettings>(
    key: K,
    value: ProjectSpecificSettings[K]
  ): void {
    const projectId = this.projectService.activeProjectId();
    if (!projectId) return;
    const current = this.activeProjectSettings();
    const updated: ProjectSpecificSettings = {
      ...current,
      [key]: value,
    };
    this.projectSettingsByProject.update((map) => ({
      ...map,
      [projectId]: updated,
    }));
    const payloadSettings = toModelSettings(updated);
    this.projectService.updateProject(projectId, { settings: payloadSettings });
  }
}
