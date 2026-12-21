package interviewplan

import (
	"slices"
	"strings"
)

type Unit struct {
	ID      string
	Members []string
	Slot    string
}

type Applicant struct {
	ID       string
	Slots    []string
	Need     int
	Blocked  map[string]bool
	Assigned []string // already on this applicant; their teams count as taken
}

type Opening struct {
	RoleID     string
	Units      []Unit
	Applicants []Applicant
}

type Pick struct {
	ApplicationID string
	Unit          Unit
}

type Result struct {
	Picks       []Pick
	Short       []string
	NoSlotMatch []string
	Loads       map[string]int
}

type Options struct {
	// When set, an applicant who picked times only gets units on one of them.
	MatchSlots bool
	// NUID to team; anyone missing is a team of one.
	TeamOf map[string]string
}

type state struct {
	opening *Opening
	app     Applicant
	blocked map[string]bool
	teams   map[string]bool
	got     int
}

type planner struct {
	Options
	loads     map[string]int
	teamLoads map[string]int
	noSlot    map[string]bool
}

func (p *planner) team(nuid string) string {
	if t := p.TeamOf[nuid]; t != "" {
		return t
	}
	return "solo:" + nuid
}

func Plan(openings []Opening, loads map[string]int, opt Options) Result {
	res := Result{Picks: []Pick{}, Short: []string{}, NoSlotMatch: []string{}, Loads: map[string]int{}}
	p := &planner{Options: opt, loads: res.Loads, teamLoads: map[string]int{}, noSlot: map[string]bool{}}
	for k, v := range loads {
		res.Loads[k] = v
		p.teamLoads[p.team(k)] += v
	}
	order := make([]*Opening, len(openings))
	for i := range openings {
		o := openings[i]
		o.Units = slices.Clone(o.Units)
		slices.SortFunc(o.Units, func(a, b Unit) int { return strings.Compare(a.ID, b.ID) })
		o.Applicants = slices.Clone(o.Applicants)
		slices.SortFunc(o.Applicants, func(a, b Applicant) int { return strings.Compare(a.ID, b.ID) })
		order[i] = &o
	}
	slices.SortStableFunc(order, func(a, b *Opening) int {
		if d := len(a.Units) - len(b.Units); d != 0 {
			return d
		}
		return strings.Compare(a.RoleID, b.RoleID)
	})

	var queues [][]*state
	rounds, width := 0, 0
	for _, o := range order {
		q := make([]*state, len(o.Applicants))
		for i, a := range o.Applicants {
			b := make(map[string]bool, len(a.Blocked))
			for k, v := range a.Blocked {
				b[k] = v
			}
			teams := map[string]bool{}
			for _, n := range a.Assigned {
				teams[p.team(n)] = true
			}
			q[i] = &state{opening: o, app: a, blocked: b, teams: teams}
			rounds = max(rounds, a.Need)
		}
		width = max(width, len(q))
		queues = append(queues, q)
	}
	for r := 0; r < rounds; r++ {
		for i := 0; i < width; i++ {
			for _, q := range queues {
				if i >= len(q) || q[i].got >= q[i].app.Need {
					continue
				}
				if u, ok := p.pick(q[i]); ok {
					res.Picks = append(res.Picks, Pick{ApplicationID: q[i].app.ID, Unit: u})
				}
			}
		}
	}
	for _, q := range queues {
		for _, s := range q {
			if s.got < s.app.Need {
				res.Short = append(res.Short, s.app.ID)
			}
			if p.noSlot[s.app.ID] {
				res.NoSlotMatch = append(res.NoSlotMatch, s.app.ID)
			}
		}
	}
	slices.Sort(res.Short)
	slices.Sort(res.NoSlotMatch)
	return res
}

// Prefers a unit whose teams aren't on the applicant yet, then the least-loaded team, then the least-loaded person.
func (p *planner) pick(s *state) (Unit, bool) {
	var free []Unit
	unblocked := false
	for _, u := range s.opening.Units {
		if len(u.Members) == 0 || slices.ContainsFunc(u.Members, func(m string) bool { return s.blocked[m] }) {
			continue
		}
		unblocked = true
		if p.MatchSlots && len(s.app.Slots) > 0 && (u.Slot == "" || !slices.Contains(s.app.Slots, u.Slot)) {
			continue
		}
		free = append(free, u)
	}
	if len(free) == 0 {
		if unblocked {
			p.noSlot[s.app.ID] = true
		}
		return Unit{}, false
	}
	best, bestKey := free[0], p.key(free[0], s)
	for _, u := range free[1:] {
		if k := p.key(u, s); slices.Compare(k, bestKey) < 0 {
			best, bestKey = u, k
		}
	}
	for _, m := range best.Members {
		p.loads[m]++
		p.teamLoads[p.team(m)]++
		s.blocked[m] = true
		s.teams[p.team(m)] = true
	}
	s.got++
	return best, true
}

func (p *planner) key(u Unit, s *state) []int {
	shared, teamLoad, load := 0, 0, 0
	for _, m := range u.Members {
		if s.teams[p.team(m)] {
			shared = 1
		}
		teamLoad = max(teamLoad, p.teamLoads[p.team(m)])
		load = max(load, p.loads[m])
	}
	return []int{shared, teamLoad, load}
}

func Panels(people []string, slotOf map[string]string, size int) [][]string {
	if size <= 0 {
		return nil
	}
	people = slices.Clone(people)
	slices.SortFunc(people, func(a, b string) int {
		if d := strings.Compare(slotOf[a], slotOf[b]); d != 0 {
			return d
		}
		return strings.Compare(a, b)
	})
	var out [][]string
	var rest []string
	for i := 0; i < len(people); {
		j := i
		for j < len(people) && slotOf[people[j]] == slotOf[people[i]] {
			j++
		}
		group := people[i:j]
		if slotOf[people[i]] == "" {
			rest = append(rest, group...)
		} else {
			for len(group) >= size {
				out = append(out, slices.Clone(group[:size]))
				group = group[size:]
			}
			rest = append(rest, group...)
		}
		i = j
	}
	for len(rest) > 0 {
		n := min(size, len(rest))
		out = append(out, slices.Clone(rest[:n]))
		rest = rest[n:]
	}
	return out
}
