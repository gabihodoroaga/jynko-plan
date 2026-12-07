export type ProjectRole = 'ADMIN' | 'MEMBER' | 'VIEWER';

export type WorkItemStatus =
  | 'BACKLOG'
  | 'TODO'
  | 'IN_PROGRESS'
  | 'IN_REVIEW'
  | 'DONE'
  | 'CANCELLED';

export type WorkItemPriority = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type WorkItemViewMode =
  | 'LIST'
  | 'BOARD'
  | 'CALENDAR'
  | 'TIMELINE'
  | 'SPREADSHEET';

export type EpicStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface UserContext {
  user_id: string;
  email: string;
  name: string;
  avatar_url?: string;
  avatar_color?: string;
}

export interface ProjectSettingsModel {
  default_new_item_status: string;
  default_new_item_priority: string;
  estimation_scale: string;
  cycle_duration_weeks: string;
  visible_board_columns: WorkItemStatus[];
  auto_assign_to_lead: boolean;
  auto_rollover_unfinished_cycle_items: boolean;
  require_estimate_before_in_progress: boolean;
  auto_lock_published_runbooks: boolean;
  create_version_on_every_save: boolean;
  background_color?: string;
  scion_enabled?: boolean;
  scion_always_auto?: boolean;
  default_git_repo_url?: string;
  default_base_branch?: string;
  scion_project_slug?: string;
  scion_template?: string;
  implement_harness?: string;
  review_harness?: string;
  implement_model?: string;
  review_model?: string;
  implement_prompt_template?: string;
  review_prompt_template?: string;
  followup_prompt_template?: string;
}

export interface Project {
  id: string;
  name: string;
  key_prefix: string;
  description: string;
  item_seq: number;
  member_ids: string[];
  settings?: ProjectSettingsModel;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  user_id: string;
  email: string;
  name: string;
  role: ProjectRole;
  joined_at: string;
}

export interface Module {
  id: string;
  project_id: string;
  name: string;
  description: string;
  lead_user_id: string;
  git_repo_url?: string;
  base_branch?: string;
  created_at: string;
  updated_at: string;
}

export interface Epic {
  id: string;
  project_id: string;
  name: string;
  description: string;
  status: EpicStatus;
  start_date?: string;
  target_date?: string;
  created_at: string;
  updated_at: string;
}

export interface Cycle {
  id: string;
  project_id: string;
  name: string;
  description: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Label {
  id: string;
  project_id: string;
  name: string;
  color: string;
  created_at: string;
}

export interface WorkItem {
  id: string;
  project_id: string;
  key: string;
  sequence_id: number;
  module_id?: string;
  epic_id?: string;
  cycle_id?: string;
  title: string;
  description: string;
  status: WorkItemStatus;
  priority: WorkItemPriority;
  assignee_id?: string;
  reporter_id: string;
  label_ids: string[];
  estimate?: number | null;
  start_date?: string;
  due_date?: string;
  sub_item_count: number;
  completed_sub_count: number;
  impl_agent_id?: string;
  impl_agent_name?: string;
  impl_agent_harness?: string;
  review_agent_id?: string;
  review_agent_name?: string;
  review_agent_harness?: string;
  created_at: string;
  updated_at: string;
}

export interface SubWorkItem {
  id: string;
  parent_item_id: string;
  title: string;
  is_completed: boolean;
  assignee_id?: string;
  created_at: string;
  updated_at: string;
}

export interface Comment {
  id: string;
  work_item_id: string;
  author_id: string;
  author_name: string;
  body: string;
  is_system?: boolean;
  slash_command?: string;
  agent_id?: string;
  agent_url?: string;
  created_at: string;
  updated_at: string;
}

export interface ScionPlaceholder {
  token: string;
  description: string;
}

export interface ScionDefaults {
  configured: boolean;
  hub_url: string;
  default_project_slug: string;
  default_template: string;
  implement_prompt_template: string;
  review_prompt_template: string;
  followup_prompt_template: string;
  placeholders: ScionPlaceholder[];
}

/** A user's default Scion options and prompts, copied into each new project they create (PLAN-26). */
export interface UserScionDefaults {
  scion_enabled: boolean;
  scion_always_auto: boolean;
  default_git_repo_url: string;
  default_base_branch: string;
  scion_project_slug: string;
  scion_template: string;
  implement_harness: string;
  review_harness: string;
  implement_model: string;
  review_model: string;
  implement_prompt_template: string;
  review_prompt_template: string;
  followup_prompt_template: string;
}

/** Response of GET/PUT /settings/scion-defaults (PLAN-26). */
export interface UserScionDefaultsResponse {
  defaults: UserScionDefaults;
  builtin: {
    implement_prompt_template: string;
    review_prompt_template: string;
    followup_prompt_template: string;
  };
  placeholders: ScionPlaceholder[];
}

export interface ScionAgent {
  id: string;
  slug?: string;
  name: string;
  project_slug?: string;
  template?: string;
  harness?: string;
  phase: string;
  activity?: string;
  url?: string;
}

export interface ScionDispatchSummary {
  ok: boolean;
  command: string;
  action?: string;
  agent_id?: string;
  agent_name?: string;
  agent_url?: string;
  harness?: string;
  error?: string;
}

export interface CreateCommentResponse extends Comment {
  dispatch_comment?: Comment;
  dispatch?: ScionDispatchSummary;
}

export interface ItemAgentsStatus {
  configured: boolean;
  hub_url: string;
  impl?: ScionAgent | null;
  review?: ScionAgent | null;
}

export interface WorkItemFilterState {
  status: string;
  priority: string;
  module_id: string;
  epic_id: string;
  cycle_id: string;
  assignee_id: string;
  label_id: string;
  search: string;
}

export const ALL_STATUSES: { value: WorkItemStatus; label: string }[] = [
  { value: 'BACKLOG', label: 'Backlog' },
  { value: 'TODO', label: 'Todo' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'DONE', label: 'Done' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const ALL_PRIORITIES: { value: WorkItemPriority; label: string }[] = [
  { value: 'URGENT', label: 'Urgent' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
  { value: 'NONE', label: 'None' },
];

export type StickyColor = 'BANANA' | 'FLAMINGO' | 'MINT' | 'LAGOON' | 'LAVENDER' | 'PEACH';

export interface Sticky {
  id: string;
  project_id: string;
  content: string;
  color: StickyColor;
  is_pinned: boolean;
  author_id: string;
  created_at: string;
  updated_at: string;
}

export interface StickyPaletteMeta {
  color: StickyColor;
  label: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  dotHex: string;
}

export interface Attachment {
  id: string;
  project_id: string;
  work_item_id?: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  storage_path: string;
  uploaded_by: string;
  uploaded_name: string;
  created_at: string;
  updated_at: string;
  url: string;
  markdown: string;
}

export const STICKY_PALETTES: StickyPaletteMeta[] = [
  {
    color: 'BANANA',
    label: 'Electric Banana',
    bgHex: '#fef08a',
    borderHex: '#facc15',
    textHex: '#713f12',
    dotHex: '#eab308',
  },
  {
    color: 'FLAMINGO',
    label: 'Disco Flamingo',
    bgHex: '#fecdd3',
    borderHex: '#fb7185',
    textHex: '#881337',
    dotHex: '#f43f5e',
  },
  {
    color: 'MINT',
    label: 'Radioactive Mint',
    bgHex: '#a7f3d0',
    borderHex: '#34d399',
    textHex: '#064e3b',
    dotHex: '#10b981',
  },
  {
    color: 'LAGOON',
    label: 'Cyber Lagoon',
    bgHex: '#bae6fd',
    borderHex: '#38bdf8',
    textHex: '#0c4a6e',
    dotHex: '#0ea5e9',
  },
  {
    color: 'LAVENDER',
    label: 'Cosmic Ube',
    bgHex: '#ddd6fe',
    borderHex: '#a78bfa',
    textHex: '#4c1d95',
    dotHex: '#8b5cf6',
  },
  {
    color: 'PEACH',
    label: 'Tangerine Dream',
    bgHex: '#fed7aa',
    borderHex: '#fb923c',
    textHex: '#7c2d12',
    dotHex: '#f97316',
  },
];
