-- Create "candidate_views" table
CREATE TABLE "public"."candidate_views" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "cycle_id" uuid NOT NULL,
  "role_id" uuid NOT NULL,
  "name" text NOT NULL,
  "config" jsonb NOT NULL,
  "display_order" integer NOT NULL DEFAULT 0,
  "created_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_candidate_views_creator" FOREIGN KEY ("created_by") REFERENCES "public"."users" ("nuid") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "fk_candidate_views_cycle" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_candidate_views_role" FOREIGN KEY ("role_id") REFERENCES "public"."roles" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- Create index "idx_candidate_views_cycle_role" to table: "candidate_views"
CREATE INDEX "idx_candidate_views_cycle_role" ON "public"."candidate_views" ("cycle_id", "role_id");
