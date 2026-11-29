CREATE TABLE "chat_messages" (
	"id" serial PRIMARY KEY,
	"session_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"cited_note_ids" jsonb DEFAULT '[]' NOT NULL,
	"subject_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exam_questions" (
	"id" serial PRIMARY KEY,
	"exam_id" integer NOT NULL,
	"question_number" integer NOT NULL,
	"question_type" text NOT NULL,
	"prompt" text NOT NULL,
	"options" jsonb,
	"correct_option_index" integer,
	"cq_parts" jsonb,
	"explanation" text DEFAULT '' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"marks" integer DEFAULT 1 NOT NULL,
	"user_option_index" integer,
	"user_cq_answers" jsonb,
	"earned_marks" real,
	"ai_feedback" text,
	"cq_part_scores" jsonb
);
--> statement-breakpoint
CREATE TABLE "exams" (
	"id" serial PRIMARY KEY,
	"title" text NOT NULL,
	"subject_id" integer,
	"exam_type" text NOT NULL,
	"difficulty" text DEFAULT 'board' NOT NULL,
	"language" text DEFAULT 'bn' NOT NULL,
	"duration_minutes" integer DEFAULT 25 NOT NULL,
	"total_marks" integer DEFAULT 20 NOT NULL,
	"obtained_marks" real,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"source_note_ids" jsonb DEFAULT '[]' NOT NULL,
	"ai_summary" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "flashcards" (
	"id" serial PRIMARY KEY,
	"subject_id" integer NOT NULL,
	"note_id" integer,
	"card_type" text DEFAULT 'gyanmulok' NOT NULL,
	"front" text NOT NULL,
	"back" text NOT NULL,
	"mastery_level" text DEFAULT 'new' NOT NULL,
	"review_count" integer DEFAULT 0 NOT NULL,
	"last_reviewed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" serial PRIMARY KEY,
	"subject_id" integer NOT NULL,
	"chapter" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"key_points" jsonb DEFAULT '[]' NOT NULL,
	"tags" jsonb DEFAULT '[]' NOT NULL,
	"source_type" text DEFAULT 'text' NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_settings" (
	"id" serial PRIMARY KEY,
	"student_name" text DEFAULT 'Rafee' NOT NULL,
	"hsc_year" integer DEFAULT 2027 NOT NULL,
	"group_name" text DEFAULT 'Science' NOT NULL,
	"target_exam_date" text DEFAULT '2027-04-01' NOT NULL,
	"daily_goal_questions" integer DEFAULT 20 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" serial PRIMARY KEY,
	"slug" text NOT NULL UNIQUE,
	"name_bn" text NOT NULL,
	"name_en" text NOT NULL,
	"paper" text NOT NULL,
	"code" text NOT NULL,
	"accent" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_subject_id_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "exam_questions" ADD CONSTRAINT "exam_questions_exam_id_exams_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_subject_id_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_subject_id_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_note_id_notes_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_subject_id_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE;