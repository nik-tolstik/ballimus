CREATE TABLE "poll_templates" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "poll_templates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"telegram_chat_id" bigint NOT NULL,
	"name" text NOT NULL,
	"question" text NOT NULL,
	"options" jsonb NOT NULL,
	"notification_threshold" integer,
	"allows_multiple_answers" boolean NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "poll_templates_options_check" CHECK (jsonb_typeof("poll_templates"."options") = 'array' and jsonb_array_length("poll_templates"."options") between 2 and 12),
	CONSTRAINT "poll_templates_threshold_check" CHECK ("poll_templates"."notification_threshold" between 1 and 1000000)
);
--> statement-breakpoint
CREATE INDEX "poll_templates_chat_name_idx" ON "poll_templates" USING btree ("telegram_chat_id","name");