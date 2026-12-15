package staffing

import "testing"

func TestMergeTeams(t *testing.T) {
	got := mergeTeams([]membership{
		{"red", "ann"}, {"red", "bob"},
		{"blue", "cat"}, {"blue", "bob"},
		{"green", "dan"},
	})
	if got["ann"] != got["cat"] || got["ann"] != got["bob"] {
		t.Errorf("bob is on red and blue, so they count as one team: %v", got)
	}
	if got["dan"] == got["ann"] || got["dan"] == "" {
		t.Errorf("green stays separate: %v", got)
	}
}
