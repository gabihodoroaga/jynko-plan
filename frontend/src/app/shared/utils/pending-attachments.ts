// Helpers for files queued in the Create work item dialog before the item exists (PLAN-28).
// Pure TypeScript so they can be unit tested with `npm run test:unit`.

/** Matches backend MaxAttachmentSize (backend/internal/service/attachment_service.go). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** Minimal file shape (a browser `File` satisfies it). */
export interface PendingFileLike {
  name: string;
  size: number;
  lastModified?: number;
}

export interface AddPendingResult<T extends PendingFileLike> {
  files: T[];
  /** Human-readable reasons for files that were not added. */
  rejected: string[];
}

function fileKey(f: PendingFileLike): string {
  return `${f.name}\u0000${f.size}\u0000${f.lastModified ?? ''}`;
}

/**
 * Appends `incoming` to `current`, skipping duplicates (same name, size and modification time)
 * and files over the size limit.
 */
export function addPendingFiles<T extends PendingFileLike>(
  current: T[],
  incoming: T[],
  maxBytes: number = MAX_ATTACHMENT_BYTES
): AddPendingResult<T> {
  const seen = new Set(current.map(fileKey));
  const files = [...current];
  const rejected: string[] = [];
  for (const f of incoming) {
    if (f.size > maxBytes) {
      rejected.push(`${f.name} is larger than ${formatFileSize(maxBytes)}`);
      continue;
    }
    const key = fileKey(f);
    if (seen.has(key)) continue;
    seen.add(key);
    files.push(f);
  }
  return { files, rejected };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function totalFileSize(files: PendingFileLike[]): number {
  return files.reduce((sum, f) => sum + (f.size || 0), 0);
}

/** Minimal node shape for drop-area checks (a DOM `Node` satisfies it). */
export interface ContainsLike {
  contains(other: unknown): boolean;
}

/**
 * True when a `dragleave` really leaves the drop area: the pointer moved to an element outside
 * `container` (or out of the window, where `relatedTarget` is null), not onto one of its children.
 */
export function isLeavingDropArea(container: unknown, relatedTarget: unknown): boolean {
  if (!relatedTarget || !container || typeof (container as ContainsLike).contains !== 'function') {
    return true;
  }
  return !(container as ContainsLike).contains(relatedTarget);
}

let pendingRefSeq = 0;

/**
 * Builds the markdown reference inserted into the Create work item description for a queued file
 * (PLAN-28). It is replaced by the attachment's real markdown once the file has been uploaded to
 * the new item, the same way the work item page replaces its "Uploading ..." placeholder.
 */
export function createPendingAttachmentRef(fileName: string): string {
  pendingRefSeq += 1;
  const safeName = (fileName || 'file').replace(/[[\]\r\n]/g, ' ').trim() || 'file';
  return `![Attachment ${safeName} #${pendingRefSeq}]()`;
}

/** Removes a pending reference (and the line break that came with it) from the description. */
export function removePendingAttachmentRef(text: string | null | undefined, ref: string): string {
  const current = text ?? '';
  const idx = current.indexOf(ref);
  if (idx < 0) return current;
  const before = current.slice(0, idx);
  let after = current.slice(idx + ref.length);
  if ((before === '' || before.endsWith('\n')) && after.startsWith('\n')) {
    after = after.slice(1);
  } else if (before.endsWith('\n') && after === '') {
    return before.slice(0, -1);
  }
  return before + after;
}
