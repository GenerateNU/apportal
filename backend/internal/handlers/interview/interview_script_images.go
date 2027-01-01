package interview

import (
	"context"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/storage"
)

type CreateScriptImageUploadInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		Filename string `json:"filename" minLength:"1" maxLength:"255" doc:"Used only for its extension: png, jpg, gif, or webp"`
	}
}

type CreateScriptImageUploadOutput struct {
	Body struct {
		UploadURL string `json:"upload_url" doc:"PUT the image's bytes here"`
		URL       string `json:"url" doc:"The image's permanent link, to put in the script"`
	}
}

func registerScriptImages(api huma.API, s *scriptImageService) {
	huma.Register(api, huma.Operation{
		OperationID: "create-script-image-upload",
		Method:      http.MethodPost,
		Path:        "/cycles/{id}/interview-script/images",
		Summary:     "Get a link to upload an interview script image",
		Description: "Chief only. Returns a signed upload URL and the public link the image will have.",
		Tags:        []string{"Interview script"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusUnprocessableEntity},
	}, s.createUpload)
}

type scriptImageService struct {
	access  *access.Checker
	storage *storage.Client
}

func (s *scriptImageService) createUpload(ctx context.Context, in *CreateScriptImageUploadInput) (*CreateScriptImageUploadOutput, error) {
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	ext := strings.ToLower(filepath.Ext(in.Body.Filename))
	if _, ok := storage.ScriptImageTypes[ext]; !ok {
		return nil, huma.Error422UnprocessableEntity("only PNG, JPG, GIF, or WebP images are supported")
	}
	path := "cycles/" + in.ID + "/" + uuid.NewString() + ext
	uploadURL, err := s.storage.CreateScriptImageUploadURL(ctx, path)
	if err != nil {
		return nil, huma.Error500InternalServerError("failed to create upload url", err)
	}
	out := &CreateScriptImageUploadOutput{}
	out.Body.UploadURL = uploadURL
	out.Body.URL = s.storage.ScriptImageURL(path)
	return out, nil
}
