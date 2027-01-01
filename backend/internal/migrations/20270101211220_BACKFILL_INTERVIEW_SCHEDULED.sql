-- Applicants with an interview time were never moved out of Interview.
UPDATE "public"."applications" a SET "stage" = 'interview_scheduled'
WHERE a.stage = 'interview' AND EXISTS (SELECT 1 FROM "public"."interviews" i WHERE i.application_id = a.id AND i.scheduled_at IS NOT NULL);
