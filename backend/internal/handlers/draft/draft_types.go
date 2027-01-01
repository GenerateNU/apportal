package draft

import "github.com/GenerateNU/apportal/backend/internal/models"

type DraftBoardOutput struct {
	Body models.DraftBoard
}

type DraftBoardsOutput struct {
	Body []models.DraftBoard
}

type ListDraftBoardsInput struct {
	ID      string `path:"id" doc:"Cycle ID"`
	RoleIDs string `query:"role_ids" doc:"Comma-separated applicant role IDs; omit for every opened board"`
}

type DraftOutput struct {
	Body models.Draft
}

type DraftScopedInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Applicant role ID; finds the all-positions board when the cycle has one"`
}

type OpenDraftInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleID            string `json:"role_id,omitempty" doc:"Applicant role ID; omit when all_roles is set"`
		AllRoles          bool   `json:"all_roles,omitempty" doc:"Open one board that drafts every position in the cycle together"`
		Rounds            int    `json:"rounds,omitempty" doc:"How many times around the board; defaults to 1" minimum:"0"`
		PlacementsEnabled bool   `json:"placements_enabled,omitempty" doc:"Chiefs place applicants on every team before picking starts"`
		PlacementsPerTeam int    `json:"placements_per_team,omitempty" doc:"How many applicants chiefs place on each team; defaults to 2" minimum:"0"`
	}
}

type UpdateDraftInput struct {
	ID   string `path:"id" doc:"Draft ID"`
	Body struct {
		Status            *models.DraftStatus `json:"status,omitempty" doc:"setup, active, or complete"`
		Rounds            *int                `json:"rounds,omitempty" doc:"How many times around the board" minimum:"1"`
		PlacementsEnabled *bool               `json:"placements_enabled,omitempty" doc:"Chiefs place applicants on every team before picking starts"`
		PlacementsPerTeam *int                `json:"placements_per_team,omitempty" doc:"How many applicants chiefs place on each team" minimum:"1"`
	}
}

type SetDraftTeamsInput struct {
	ID   string `path:"id" doc:"Draft ID"`
	Body struct {
		PreferenceListIDs []string `json:"preference_list_ids" doc:"The drafting groups, in the order they pick" minItems:"1" maxItems:"50"`
	}
}

type SetDraftTeamMaxPicksInput struct {
	ID     string `path:"id" doc:"Draft ID"`
	TeamID string `path:"team_id" doc:"Draft team ID"`
	Body   struct {
		MaxPicks *int `json:"max_picks" nullable:"true" minimum:"0" doc:"Most applicants this team takes; null for no limit"`
	}
}

type SetDraftMaxPicksInput struct {
	ID   string `path:"id" doc:"Draft ID"`
	Body struct {
		MaxPicks *int `json:"max_picks" nullable:"true" minimum:"0" doc:"Most applicants each team takes; null for no limit"`
	}
}

type MakeDraftPickInput struct {
	ID   string `path:"id" doc:"Draft ID"`
	Body struct {
		ApplicationID string `json:"application_id"`
		PickNumber    int    `json:"pick_number,omitempty" doc:"Which slot to fill; omit for the one on the clock" minimum:"0"`
	}
}

type DraftPickOutput struct {
	Body models.DraftPick
}

type ReplaceDraftPickInput struct {
	ID         string `path:"id" doc:"Draft ID"`
	PickNumber int    `path:"pick_number" doc:"Which slot to change" minimum:"1"`
	Body       struct {
		ApplicationID string `json:"application_id"`
	}
}

type RemoveDraftPickInput struct {
	ID         string `path:"id" doc:"Draft ID"`
	PickNumber int    `path:"pick_number" doc:"Which slot to empty" minimum:"1"`
}

type DraftIDInput struct {
	ID string `path:"id" doc:"Draft ID"`
}

type FinishDraftOutput struct {
	Body struct {
		Rejected int `json:"rejected" doc:"How many undrafted applicants were turned down"`
	}
}

type DraftedApplicationsOutput struct {
	Body map[string]string
}

type DraftUpdate struct {
	Status            *models.DraftStatus
	Rounds            *int
	PlacementsEnabled *bool
	PlacementsPerTeam *int
}
