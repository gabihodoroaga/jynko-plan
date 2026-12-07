package repository

import (
	"context"
	"strings"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/gabihodoroaga/jynko-plan/internal/model"
)

// ScionDefaultsRepository persists each user's default Scion options for new projects (PLAN-26).
type ScionDefaultsRepository interface {
	// Get returns the saved defaults for userID, or ErrNotFound when none were saved.
	Get(ctx context.Context, userID string) (*model.ScionDefaults, error)
	Save(ctx context.Context, userID string, defaults *model.ScionDefaults) error
}

type firestoreScionDefaultsRepository struct {
	fc *FirestoreClient
}

// NewScionDefaultsRepository creates a Firestore-backed ScionDefaultsRepository.
func NewScionDefaultsRepository(fc *FirestoreClient) ScionDefaultsRepository {
	return &firestoreScionDefaultsRepository{fc: fc}
}

func (r *firestoreScionDefaultsRepository) collectionName() string {
	base := strings.TrimSpace(r.fc.ProjectsCollection)
	if base == "" {
		base = "jp-dev-projects"
	}
	return base + "-scion-defaults"
}

func (r *firestoreScionDefaultsRepository) Get(ctx context.Context, userID string) (*model.ScionDefaults, error) {
	id := strings.TrimSpace(userID)
	if id == "" || strings.Contains(id, "/") {
		return nil, ErrNotFound
	}
	snap, err := r.fc.Client.Collection(r.collectionName()).Doc(id).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, ErrNotFound
		}
		return nil, err
	}
	var d model.ScionDefaults
	if err := snap.DataTo(&d); err != nil {
		return nil, err
	}
	return &d, nil
}

func (r *firestoreScionDefaultsRepository) Save(ctx context.Context, userID string, defaults *model.ScionDefaults) error {
	id := strings.TrimSpace(userID)
	if id == "" || strings.Contains(id, "/") || defaults == nil {
		return ErrNotFound
	}
	defaults.UpdatedAt = time.Now().UTC()
	_, err := r.fc.Client.Collection(r.collectionName()).Doc(id).Set(ctx, defaults)
	return err
}
