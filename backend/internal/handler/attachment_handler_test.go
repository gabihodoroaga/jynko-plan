package handler

import (
	"bytes"
	"context"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/service"
	"github.com/gabihodoroaga/jynko-plan/internal/storage"
)

type memAttachmentRepo struct{ items map[string]*model.Attachment }

func (m *memAttachmentRepo) List(context.Context, string, string) ([]model.Attachment, error) {
	return nil, nil
}
func (m *memAttachmentRepo) GetByID(context.Context, string, string) (*model.Attachment, error) {
	return nil, nil
}
func (m *memAttachmentRepo) Create(_ context.Context, a *model.Attachment) error {
	m.items[a.ID] = a
	return nil
}
func (m *memAttachmentRepo) Delete(context.Context, string, string) error { return nil }

// TestUploadAttachment_SlowBodyOutlivesServerReadTimeout reproduces PLAN-14:
// a multipart upload whose body takes longer than the server-wide read
// timeout must still succeed instead of the connection being cut (which the
// browser/service worker surfaces as a 504).
func TestUploadAttachment_SlowBodyOutlivesServerReadTimeout(t *testing.T) {
	gin.SetMode(gin.TestMode)
	store, err := storage.NewLocalStorageProvider(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	repo := &memAttachmentRepo{items: map[string]*model.Attachment{}}
	h := NewAttachmentHandler(service.NewAttachmentService(repo, store))

	r := gin.New()
	r.POST("/projects/:projectId/attachments", h.UploadAttachment)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: r, ReadTimeout: 300 * time.Millisecond, WriteTimeout: 300 * time.Millisecond}
	go func() { _ = srv.Serve(ln) }()
	defer srv.Close()

	var form bytes.Buffer
	mw := multipart.NewWriter(&form)
	_ = mw.WriteField("itemId", "item-1")
	fw, _ := mw.CreateFormFile("file", "Screenshot 2026-11-25 at 10.32.22.png")
	_, _ = fw.Write(bytes.Repeat([]byte{0x89}, 64*1024))
	_ = mw.Close()
	payload := form.Bytes()

	pr, pw := io.Pipe()
	go func() {
		// Trickle the body over ~900ms, three times the server read timeout.
		const chunks = 9
		step := len(payload)/chunks + 1
		for i := 0; i < len(payload); i += step {
			end := i + step
			if end > len(payload) {
				end = len(payload)
			}
			if _, err := pw.Write(payload[i:end]); err != nil {
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		_ = pw.Close()
	}()

	req, _ := http.NewRequest(http.MethodPost, "http://"+ln.Addr().String()+"/projects/p1/attachments", pr)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		t.Fatalf("slow upload failed at the transport level: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusCreated {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("expected 201, got %d: %s", resp.StatusCode, body)
	}
	if len(repo.items) != 1 {
		t.Fatalf("expected 1 stored attachment, got %d", len(repo.items))
	}
}
