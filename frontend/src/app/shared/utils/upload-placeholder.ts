/**
 * Helpers for the inline "Uploading <file>..." markdown placeholder that is
 * inserted into a description/comment while a pasted or dropped file uploads
 * (PLAN-14).
 *
 * The placeholder text itself is what gets searched for when the upload
 * finishes, so it must be inserted verbatim. Previously the leading newline
 * was trimmed when the target text was empty, which made the later
 * `replace()` miss and left the comment stuck on "Uploading ...".
 */

let uploadSeq = 0;

/** Builds a unique, single-line placeholder for one file upload. */
export function createUploadPlaceholder(fileName: string): string {
  uploadSeq += 1;
  const safeName = (fileName || 'file').replace(/[[\]\r\n]/g, ' ').trim() || 'file';
  return `![Uploading ${safeName}... #${uploadSeq}]()`;
}

/** Appends the placeholder on its own line. */
export function insertUploadPlaceholder(current: string | null | undefined, placeholder: string): string {
  const text = current ?? '';
  if (!text) return placeholder;
  return text.endsWith('\n') ? `${text}${placeholder}` : `${text}\n${placeholder}`;
}

/**
 * Replaces the placeholder with the final markdown (or failure note). If the
 * user deleted the placeholder while the upload was running, the replacement
 * is appended so the uploaded file link is not lost.
 */
export function replaceUploadPlaceholder(
  current: string | null | undefined,
  placeholder: string,
  replacement: string
): string {
  const text = current ?? '';
  if (text.includes(placeholder)) {
    return text.replace(placeholder, () => replacement);
  }
  return insertUploadPlaceholder(text, replacement);
}
