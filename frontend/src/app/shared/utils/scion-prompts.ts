// Helpers for comparing and updating project prompt templates against the default prompts (PLAN-26).

export type ScionPromptKind = 'implement' | 'review' | 'followup';

export interface ScionPromptSet {
  implement_prompt_template: string;
  review_prompt_template: string;
  followup_prompt_template: string;
}

export function promptField(kind: ScionPromptKind): keyof ScionPromptSet {
  return kind === 'implement'
    ? 'implement_prompt_template'
    : kind === 'review'
      ? 'review_prompt_template'
      : 'followup_prompt_template';
}

/**
 * The default prompt for a kind: the user's default from General settings when set,
 * otherwise the built-in prompt.
 */
export function resolveDefaultPrompt(
  kind: ScionPromptKind,
  userDefaults: Partial<ScionPromptSet> | null | undefined,
  builtin: Partial<ScionPromptSet> | null | undefined
): string {
  const field = promptField(kind);
  const own = userDefaults?.[field] ?? '';
  if (own.trim().length > 0) return own;
  return builtin?.[field] ?? '';
}

/** Whether two prompts differ, ignoring line-ending style and trailing whitespace. */
export function promptsDiffer(a: string, b: string): boolean {
  return normalizePrompt(a) !== normalizePrompt(b);
}

function normalizePrompt(text: string): string {
  return (text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n+$/, '');
}

export type DiffLineType = 'same' | 'added' | 'removed';

export interface DiffLine {
  type: DiffLineType;
  text: string;
}

/**
 * Line-based diff (longest common subsequence) from `from` to `to`.
 * `removed` lines exist only in `from`; `added` lines exist only in `to`.
 */
export function diffLines(from: string, to: string): DiffLine[] {
  const a = splitLines(from);
  const b = splitLines(to);
  const n = a.length;
  const m = b.length;
  // lcs[i][j] = LCS length of a[i..] and b[j..]
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ type: 'removed', text: a[i++] });
    } else {
      out.push({ type: 'added', text: b[j++] });
    }
  }
  while (i < n) out.push({ type: 'removed', text: a[i++] });
  while (j < m) out.push({ type: 'added', text: b[j++] });
  return out;
}

function splitLines(text: string): string[] {
  const normalized = normalizePrompt(text);
  return normalized.length === 0 ? [] : normalized.split('\n');
}
