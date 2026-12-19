package utils

import "strings"

// ReturnerSQL is true when app's applicant was accepted in an earlier cycle, or user is flagged by hand.
func ReturnerSQL(app, user string) string {
	return "(" + user + ".returner_kind IS NOT NULL OR " + pastAccepted(app, false) + ")"
}

// RoleReturnerSQL is true when app's applicant was accepted for a same-named role in an earlier cycle of the branch.
func RoleReturnerSQL(app string) string {
	return pastAccepted(app, true)
}

func pastAccepted(app string, sameRole bool) string {
	q := `EXISTS (SELECT 1 FROM applications pa
		JOIN cycles pc ON pc.id = pa.cycle_id
		JOIN cycles cc ON cc.id = APP.cycle_id`
	if sameRole {
		q += `
		JOIN roles pr ON pr.id = pa.role_id
		JOIN roles cr ON cr.id = APP.role_id`
	}
	q += `
		WHERE pa.user_nuid = APP.user_nuid AND pa.stage = 'accepted' AND pc.created_at < cc.created_at`
	if sameRole {
		q += ` AND pc.branch_id = cc.branch_id AND lower(btrim(pr.name)) = lower(btrim(cr.name))`
	}
	return strings.ReplaceAll(q, "APP", app) + ")"
}
