package user

import "github.com/GenerateNU/apportal/backend/internal/models"

type UserOutput struct {
	Body models.User
}

type UsersOutput struct {
	Body struct {
		Users      []models.User `json:"users"`
		HasMore    bool          `json:"has_more" doc:"True if more results exist beyond this page"`
		NextCursor string        `json:"next_cursor,omitempty"`
	}
}

type CreateUserInput struct {
	Body struct {
		NUID           string            `json:"nuid" minLength:"1"`
		Email          string            `json:"email" format:"email"`
		FullName       string            `json:"full_name" minLength:"1"`
		Roles          []models.UserRole `json:"roles,omitempty" doc:"Omit to default to applicant"`
		GraduationYear *int              `json:"graduation_year,omitempty"`
		Major          *string           `json:"major,omitempty"`
		GithubUsername *string           `json:"github_username,omitempty"`
	}
}

type ListUsersInput struct {
	Role   string `query:"role" doc:"Optional filter: a global role (applicant, admin), or lead/chief for anyone with that role on some cycle"`
	Limit  int    `query:"limit" doc:"Max results per page; omit (or 0) to return all matching users"`
	Cursor string `query:"cursor" doc:"next_cursor from the previous page; omit for the first page"`
}

type UserNUIDInput struct {
	NUID string `path:"nuid"`
}

type MeInput struct{}

type UpdateUserInput struct {
	NUID string `path:"nuid"`
	Body struct {
		Email          *string              `json:"email,omitempty" format:"email"`
		FullName       *string              `json:"full_name,omitempty" minLength:"1"`
		Roles          []models.UserRole    `json:"roles,omitempty"`
		GraduationYear *int                 `json:"graduation_year,omitempty"`
		Major          *string              `json:"major,omitempty"`
		GithubUsername *string              `json:"github_username,omitempty"`
		ReturnerKind   *models.ReturnerKind `json:"returner_kind,omitempty" doc:"Sets the returner kind; clear it with PUT /applications/{id}/returner"`
	}
}

type UserCreate struct {
	NUID           string
	Email          string
	FullName       string
	Roles          []models.UserRole
	GraduationYear *int
	Major          *string
	GithubUsername *string
}

type UserUpdate struct {
	Email          *string
	FullName       *string
	Roles          []models.UserRole
	GraduationYear *int
	Major          *string
	GithubUsername *string
	ReturnerKind   *models.ReturnerKind
}
