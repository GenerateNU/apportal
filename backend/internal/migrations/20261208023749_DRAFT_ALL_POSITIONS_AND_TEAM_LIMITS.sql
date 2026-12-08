-- Modify "draft_teams" table
ALTER TABLE "public"."draft_teams" ADD CONSTRAINT "draft_teams_max_picks_check" CHECK (max_picks >= 0), ADD COLUMN "max_picks" integer NULL;
-- Modify "drafts" table
ALTER TABLE "public"."drafts" ALTER COLUMN "role_id" DROP NOT NULL;
-- Create index "drafts_cycle_id_all_roles_key" to table: "drafts"
CREATE UNIQUE INDEX "drafts_cycle_id_all_roles_key" ON "public"."drafts" ("cycle_id") WHERE (role_id IS NULL);
