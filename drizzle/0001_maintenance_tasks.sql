CREATE TABLE `maintenance_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`home_id` text NOT NULL,
	`title` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`interval_days` integer NOT NULL,
	`last_done_at` integer,
	`next_due_at` integer NOT NULL,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`home_id`) REFERENCES `homes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `maintenance_home_due_idx` ON `maintenance_tasks` (`home_id`,`next_due_at`);--> statement-breakpoint
CREATE INDEX `maintenance_entity_idx` ON `maintenance_tasks` (`entity_type`,`entity_id`);