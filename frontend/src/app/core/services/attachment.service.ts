import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent, HttpHeaders, HttpRequest } from '@angular/common/http';
import { Observable, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Attachment } from '../models/project.model';
import { ApiService } from './api.service';

/**
 * Fail an upload if no progress/response event arrives for this long, so the
 * inline "Uploading ..." placeholder never stays stuck forever (PLAN-14).
 */
export const UPLOAD_IDLE_TIMEOUT_MS = 120_000;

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
