package service

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/gabihodoroaga/jynko-plan/internal/model"
)

// stallingStorage simulates a storage backend that never finishes a write
// until its context is cancelled (PLAN-14).
type stallingStorage struct {
	deleted   []string
	deleteErr error
}

func (s *stallingStorage) Save(ctx context.Context, _ string, _ string, _ io.Reader) error {
	<-ctx.Done()
	return ctx.Err()
}
func (s *stallingStorage) Open(context.Context, string) (io.ReadCloser, error) {
	return nil, errors.New("not implemented")
}
func (s *stallingStorage) Delete(ctx context.Context, p string) error {
	if ctx.Err() != nil {
		s.deleteErr = ctx.Err()
	}
	s.deleted = append(s.deleted, p)
	return nil
}
func (s *stallingStorage) Close() error { return nil }

func TestAttachmentService_UploadStorageTimeout(t *testing.T) {
	store := &stallingStorage{}
	repo := newMockAttachmentRepo()
	svc := NewAttachmentService(repo, store)
	if svc.StorageTimeout != DefaultAttachmentStorageTimeout {
		t.Fatalf("expected default storage timeout, got %v", svc.StorageTimeout)
	}
	svc.StorageTimeout = 50 * time.Millisecond

	start := time.Now()
	_, err := svc.UploadAttachment(context.Background(), "p1", model.UserContext{UserID: "u1"}, "item-1",
		"Screenshot 2026-11-25 at 10.32.22.png", "image/png", 4, strings.NewReader("data"))
	if err == nil {
		t.Fatal("expected an error when storage stalls")
	}
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected deadline exceeded, got %v", err)
	}
	if elapsed := time.Since(start); elapsed > 2*time.Second {
		t.Fatalf("upload should fail fast after the storage timeout, took %v", elapsed)
	}
	if len(store.deleted) != 1 {
		t.Fatalf("expected partial blob cleanup, got %v", store.deleted)
	}
	if store.deleteErr != nil {
		t.Fatalf("cleanup must not run with an expired context: %v", store.deleteErr)
	}
	if len(repo.items) != 0 {
		t.Fatalf("no metadata should be stored on failure, got %d", len(repo.items))
	}
}
