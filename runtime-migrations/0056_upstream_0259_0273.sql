CREATE TABLE `agent_message_tasks` (
	`source_inbox_id` text PRIMARY KEY NOT NULL,
	`sender_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	`receipt_inbox_id` text,
	FOREIGN KEY (`sender_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipient_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_amt_receipt` ON `agent_message_tasks` (`receipt_inbox_id`);--> statement-breakpoint
CREATE INDEX `idx_amt_sender` ON `agent_message_tasks` (`sender_id`,`created_at`,`source_inbox_id`);--> statement-breakpoint
CREATE INDEX `idx_amt_recipient` ON `agent_message_tasks` (`recipient_id`,`created_at`,`source_inbox_id`);--> statement-breakpoint
CREATE INDEX `idx_amt_open_sender` ON `agent_message_tasks` (`sender_id`,`created_at`,`source_inbox_id`) WHERE "receipt_inbox_id" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_amt_open_recipient` ON `agent_message_tasks` (`recipient_id`,`created_at`,`source_inbox_id`) WHERE "receipt_inbox_id" IS NULL;--> statement-breakpoint
CREATE TABLE `executor_session_cleanups` (
	`device_id` text NOT NULL,
	`session_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`device_id`, `session_id`)
);
--> statement-breakpoint
CREATE TABLE `narrator_communication_nodes` (
	`narrator_id` text PRIMARY KEY NOT NULL,
	`parent_narrator_id` text,
	`original_parent_narrator_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`narrator_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_narrator_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`original_parent_narrator_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_communication_nodes_not_self" CHECK("narrator_communication_nodes"."parent_narrator_id" is null or "narrator_communication_nodes"."parent_narrator_id" <> "narrator_communication_nodes"."narrator_id"),
	CONSTRAINT "ck_communication_nodes_version" CHECK("narrator_communication_nodes"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX `idx_communication_nodes_parent` ON `narrator_communication_nodes` (`parent_narrator_id`);--> statement-breakpoint
CREATE INDEX `idx_communication_nodes_original_parent` ON `narrator_communication_nodes` (`original_parent_narrator_id`);--> statement-breakpoint
CREATE TABLE `narrator_communication_peers` (
	`id` text PRIMARY KEY NOT NULL,
	`endpoint_lo` text NOT NULL,
	`endpoint_hi` text NOT NULL,
	`created_by` text,
	`source` text NOT NULL,
	`admission_id` text,
	`message_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`endpoint_lo`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`endpoint_hi`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_communication_peers_canonical" CHECK("narrator_communication_peers"."endpoint_lo" < "narrator_communication_peers"."endpoint_hi")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_communication_peers_pair` ON `narrator_communication_peers` (`endpoint_lo`,`endpoint_hi`);--> statement-breakpoint
CREATE INDEX `idx_communication_peers_hi` ON `narrator_communication_peers` (`endpoint_hi`);--> statement-breakpoint
CREATE INDEX `idx_communication_peers_created_by` ON `narrator_communication_peers` (`created_by`);--> statement-breakpoint
CREATE TABLE `project_teams` (
	`narrator_id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`base_branch` text NOT NULL,
	`brief` text DEFAULT '' NOT NULL,
	`settings_json` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`narrator_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_project_teams_status" CHECK("project_teams"."status" in ('active', 'archived')),
	CONSTRAINT "ck_project_teams_brief_bytes" CHECK(length(cast("project_teams"."brief" as blob)) <= 4096),
	CONSTRAINT "ck_project_teams_settings_bytes" CHECK(length(cast("project_teams"."settings_json" as blob)) <= 16384)
);
--> statement-breakpoint
CREATE INDEX `idx_project_teams_project_status` ON `project_teams` (`project_id`,`status`,`narrator_id`);--> statement-breakpoint
CREATE INDEX `idx_project_teams_created_by` ON `project_teams` (`created_by`);--> statement-breakpoint
CREATE TABLE `team_path_locks` (
	`project_id` text NOT NULL,
	`pattern` text NOT NULL,
	`holder_narrator_id` text NOT NULL,
	`team_id` text NOT NULL,
	`assigned_by` text,
	`assigned_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `pattern`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`holder_narrator_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `project_teams`(`narrator_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_team_path_locks_pattern_length" CHECK(length("team_path_locks"."pattern") between 1 and 200)
);
--> statement-breakpoint
CREATE INDEX `idx_team_path_locks_holder` ON `team_path_locks` (`holder_narrator_id`);--> statement-breakpoint
CREATE INDEX `idx_team_path_locks_team` ON `team_path_locks` (`team_id`);--> statement-breakpoint
CREATE TABLE `team_work_events` (
	`id` text PRIMARY KEY NOT NULL,
	`work_item_id` text,
	`team_id` text NOT NULL,
	`kind` text NOT NULL,
	`actor_kind` text NOT NULL,
	`actor_id` text,
	`detail_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`work_item_id`) REFERENCES `team_work_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `project_teams`(`narrator_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_team_work_events_actor_kind" CHECK("team_work_events"."actor_kind" in ('person', 'agent', 'system')),
	CONSTRAINT "ck_team_work_events_detail_bytes" CHECK("team_work_events"."detail_json" is null or length(cast("team_work_events"."detail_json" as blob)) <= 8192)
);
--> statement-breakpoint
CREATE INDEX `idx_team_work_events_team_created` ON `team_work_events` (`team_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_events_item_created` ON `team_work_events` (`work_item_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_events_team_kind_created` ON `team_work_events` (`team_id`,`kind`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `team_work_item_dependencies` (
	`item_id` text NOT NULL,
	`depends_on_item_id` text NOT NULL,
	`team_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`item_id`, `depends_on_item_id`),
	FOREIGN KEY (`item_id`) REFERENCES `team_work_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`depends_on_item_id`) REFERENCES `team_work_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `project_teams`(`narrator_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_team_work_item_dependencies_self" CHECK("team_work_item_dependencies"."item_id" <> "team_work_item_dependencies"."depends_on_item_id")
);
--> statement-breakpoint
CREATE INDEX `idx_team_work_item_dependencies_target` ON `team_work_item_dependencies` (`depends_on_item_id`,`item_id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_item_dependencies_team` ON `team_work_item_dependencies` (`team_id`);--> statement-breakpoint
CREATE TABLE `team_work_items` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`project_id` text NOT NULL,
	`title` text NOT NULL,
	`kind` text DEFAULT 'change' NOT NULL,
	`state` text DEFAULT 'queued' NOT NULL,
	`branch_name` text,
	`base_ref` text,
	`worktree_resource_id` text,
	`head_sha` text,
	`worker_narrator_id` text,
	`review_rounds` integer DEFAULT 0 NOT NULL,
	`last_review` text,
	`changed_paths_json` text,
	`changed_paths_at_sha` text,
	`outline_space_id` text,
	`outline_block_id` text,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `project_teams`(`narrator_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`worktree_resource_id`) REFERENCES `narrator_worktree_resources`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`worker_narrator_id`) REFERENCES `narrators`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_team_work_items_state" CHECK("team_work_items"."state" in ('queued', 'in_progress', 'in_review', 'ready', 'merged', 'cancelled')),
	CONSTRAINT "ck_team_work_items_last_review" CHECK("team_work_items"."last_review" is null or "team_work_items"."last_review" in ('blocker', 'clear')),
	CONSTRAINT "ck_team_work_items_review_rounds" CHECK("team_work_items"."review_rounds" >= 0),
	CONSTRAINT "ck_team_work_items_changed_paths_bytes" CHECK("team_work_items"."changed_paths_json" is null or length(cast("team_work_items"."changed_paths_json" as blob)) <= 131072)
);
--> statement-breakpoint
CREATE INDEX `idx_team_work_items_team_state` ON `team_work_items` (`team_id`,`state`,`id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_items_project_state` ON `team_work_items` (`project_id`,`state`,`id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_items_worktree` ON `team_work_items` (`worktree_resource_id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_items_worker` ON `team_work_items` (`worker_narrator_id`);--> statement-breakpoint
CREATE INDEX `idx_team_work_items_created_by` ON `team_work_items` (`created_by`);--> statement-breakpoint
ALTER TABLE `background_tasks` ADD `principal_json` text;--> statement-breakpoint
ALTER TABLE `background_tasks` ADD `executor_session_json` text;--> statement-breakpoint
CREATE INDEX `idx_bg_tasks_active` ON `background_tasks` (`status`) WHERE "status" IN ('running','paused');--> statement-breakpoint
CREATE INDEX `idx_bg_tasks_parent_alias` ON `background_tasks` (`parent_narrator_id`,`alias`,`created_at`) WHERE "alias" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_bg_tasks_parent_live_alias` ON `background_tasks` (`parent_narrator_id`,`alias`) WHERE "alias" IS NOT NULL AND "status" IN ('running', 'paused');--> statement-breakpoint
ALTER TABLE `narrators` ADD `title_slug` text;--> statement-breakpoint
ALTER TABLE `narrators` ADD `alias_selector` text;--> statement-breakpoint
ALTER TABLE `narrators` ADD `ask_in_passing_group_id` text REFERENCES narrators(id);--> statement-breakpoint
ALTER TABLE `narrators` ADD `archived_with_narrator_id` text REFERENCES narrators(id);--> statement-breakpoint
CREATE INDEX `idx_narrators_ask_in_passing_group` ON `narrators` (`ask_in_passing_group_id`);--> statement-breakpoint
CREATE INDEX `idx_narrators_archived_with` ON `narrators` (`archived_with_narrator_id`);--> statement-breakpoint
CREATE INDEX `idx_narrators_parent_title_slug` ON `narrators` (`parent_narrator_id`,`title_slug`) WHERE "parent_narrator_id" IS NOT NULL AND "title_slug" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_narrators_parent_alias_selector` ON `narrators` (`parent_narrator_id`,`alias_selector`) WHERE "parent_narrator_id" IS NOT NULL AND "alias_selector" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_narrators_addressable_parent_created` ON `narrators` (`parent_narrator_id`,`created_at`,`id`) WHERE "parent_narrator_id" IS NOT NULL AND "status" IN ('idle', 'working', 'waiting');--> statement-breakpoint
ALTER TABLE `scheduled_tasks` ADD `device_id` text;--> statement-breakpoint
ALTER TABLE `terminals` ADD `executor_session_id` text;--> statement-breakpoint
ALTER TABLE `user_preferences` ADD `composer_paste_attachment_chars` integer DEFAULT 5000 NOT NULL;--> statement-breakpoint
ALTER TABLE `user_recent_tabs` ADD `project_id` text;