ALTER TABLE "exam_questions" ADD COLUMN "explanation_details" jsonb;--> statement-breakpoint
ALTER TABLE "exam_questions" ADD COLUMN "presentation_format" text DEFAULT 'text' NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_questions" ADD COLUMN "visual_spec" jsonb;--> statement-breakpoint
ALTER TABLE "exam_questions" ADD COLUMN "verification_status" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_questions" ADD COLUMN "verification_meta" jsonb;--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "presentation_mode" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "visuals" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "uncertainties" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "exams" ALTER COLUMN "difficulty" SET DEFAULT 'standard';