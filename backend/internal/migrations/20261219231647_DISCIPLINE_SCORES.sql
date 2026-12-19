-- Modify "lead_assignments" table
ALTER TABLE "public"."lead_assignments" ADD COLUMN "route_option" text NULL;
-- Modify "review_cutoffs" table
ALTER TABLE "public"."review_cutoffs" DROP CONSTRAINT "review_cutoffs_pkey", ADD COLUMN "option" text NOT NULL DEFAULT '', ADD PRIMARY KEY ("cycle_id", "role_id", "option");
-- Create "interview_routes" table
CREATE TABLE "public"."interview_routes" (
  "application_id" uuid NOT NULL,
  "option" text NOT NULL,
  "set_by" text NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("application_id"),
  CONSTRAINT "fk_interview_routes_application" FOREIGN KEY ("application_id") REFERENCES "public"."applications" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_interview_routes_setter" FOREIGN KEY ("set_by") REFERENCES "public"."users" ("nuid") ON UPDATE NO ACTION ON DELETE NO ACTION
);
