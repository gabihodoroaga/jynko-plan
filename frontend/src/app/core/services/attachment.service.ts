import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent, HttpEventType, HttpHeaders, HttpRequest } from '@angular/common/http';
import { Observable, catchError, concatMap, defaultIfEmpty, filter, from, map, of, reduce, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Attachment } from '../models/project.model';
import { ApiService } from './api.service';

/**
 * Fail an upload if no progress/response event arrives for this long, so the
 * inline "Uploading ..." placeholder never stays stuck forever (PLAN-14).
 */
export const UPLOAD_IDLE_TIMEOUT_MS = 120_000;

export interface UploadManyResult {
  uploaded: Attachment[];
  /** Each uploaded attachment with the file it came from, in upload order. */
  uploadedFiles: { file: File; attachment: Attachment }[];
  failed: { file: File; error: string }[];
}

@Injectable({
  providedIn: 'root',
})
export class AttachmentService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);
  private readonly baseUrl = environment.apiBaseUrl;

  upload(projectId: string, file: File, itemId?: string): Observable<HttpEvent<Attachment>> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    if (itemId) {
      formData.append('itemId', itemId);
    }

    const req = new HttpRequest(
      'POST',
      `${this.baseUrl}/projects/${projectId}/attachments`,
      formData,
      {
        reportProgress: true,
        // Send multipart uploads straight to the network instead of through
        // the Angular service worker. The worker re-issues the request with
        // fetch() and turns any network failure into a synthetic
        // "504 Gateway Timeout", hiding the real error (PLAN-14).
        headers: new HttpHeaders({ 'ngsw-bypass': 'true' }),
      }
    );
    return this.http.request<Attachment>(req).pipe(timeout({ each: UPLOAD_IDLE_TIMEOUT_MS }));
  }

  /**
   * Uploads `files` one after another to the work item `itemId` (PLAN-28). A failed file does not
   * stop the others; failures are reported in the result. `onFileStart` is called before each upload.
   */
  uploadMany(
    projectId: string,
    files: File[],
    itemId: string,
    onFileStart?: (file: File, index: number) => void
  ): Observable<UploadManyResult> {
    const empty: UploadManyResult = { uploaded: [], uploadedFiles: [], failed: [] };
    if (files.length === 0) return of(empty);
    return from(files.map((file, index) => ({ file, index }))).pipe(
      concatMap(({ file, index }) => {
        onFileStart?.(file, index);
        return this.upload(projectId, file, itemId).pipe(
          filter((e) => e.type === HttpEventType.Response),
          map((e) => ({ file, attachment: (e as { body: Attachment | null }).body, error: '' })),
          defaultIfEmpty({ file, attachment: null as Attachment | null, error: 'No response from server' }),
          catchError((err) =>
            of({
              file,
              attachment: null as Attachment | null,
              error: err?.error?.error || err?.message || `Failed to upload ${file.name}`,
            })
          )
        );
      }),
      reduce<{ file: File; attachment: Attachment | null; error: string }, UploadManyResult>(
        (acc, r) =>
          r.attachment && !r.error
            ? {
                ...acc,
                uploaded: [...acc.uploaded, r.attachment],
                uploadedFiles: [...acc.uploadedFiles, { file: r.file, attachment: r.attachment }],
              }
            : { ...acc, failed: [...acc.failed, { file: r.file, error: r.error || 'Upload failed' }] },
        empty
      )
    );
  }

  list(projectId: string, itemId?: string): Observable<Attachment[]> {
    return this.api.get<Attachment[]>(`/projects/${projectId}/attachments`, {
      itemId,
    });
  }

  delete(projectId: string, attachmentId: string): Observable<{ status: string }> {
    return this.api.delete<{ status: string }>(
      `/projects/${projectId}/attachments/${attachmentId}`
    );
  }
}
