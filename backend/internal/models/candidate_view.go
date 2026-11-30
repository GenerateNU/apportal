package models

import (
	"encoding/json"
	"time"
)

type CandidateView struct {
	ID           string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string          `json:"cycle_id" gorm:"type:uuid;not null;index:idx_candidate_views_cycle_role,priority:1"`
	RoleID       string          `json:"role_id" gorm:"type:uuid;not null;index:idx_candidate_views_cycle_role,priority:2"`
	Name         string          `json:"name" gorm:"not null"`
	Config       json.RawMessage `json:"config" doc:"Filters, layout and sort, as the frontend defines them" gorm:"serializer:jsonb;type:jsonb;not null"`
	DisplayOrder int             `json:"display_order" gorm:"type:integer;not null;default:0"`
	CreatedBy    string          `json:"created_by" gorm:"not null"`
	CreatedAt    time.Time       `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt    time.Time       `json:"updated_at" gorm:"not null;default:now()"`
	Cycle        Cycle           `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role         Role            `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
	Creator      User            `json:"-" gorm:"foreignKey:CreatedBy;references:NUID"`
}
