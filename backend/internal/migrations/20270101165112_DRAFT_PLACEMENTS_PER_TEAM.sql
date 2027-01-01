-- Modify "drafts" table
ALTER TABLE "public"."drafts" ADD COLUMN "placements_per_team" integer NOT NULL DEFAULT 2, ADD CONSTRAINT "drafts_placements_per_team_check" CHECK (placements_per_team > 0);
