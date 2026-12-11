import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// ──────────────────────────────────────────────────────────────────────────────
// Postgres → SQLite (Cloudflare D1) type mapping
//
// This schema was migrated off Neon Postgres. The substitutions, stated once,
// so the rest of the file reads without commentary:
//
//   uuid().defaultRandom()  → text().$defaultFn(crypto.randomUUID)
//   timestamp(withTimezone) → integer({ mode: "timestamp" })  [epoch SECONDS]
//   boolean()               → integer({ mode: "boolean" })    [0/1]
//   jsonb()                 → text({ mode: "json" })
//   numeric(p, s)           → text()
//
// UUID primary keys are kept (as text) rather than switching to autoincrement
// integers: the migrated rows carry their original ids, every FK already
// points at them, and Better Auth is configured to mint `crypto.randomUUID()`
// so newly-created rows match the existing shape.
//
// Timestamps are epoch SECONDS, not milliseconds — `mode: "timestamp"` is
// seconds and `mode: "timestamp_ms"` is milliseconds. Everything here uses
// seconds, and the `unixepoch()` SQL default agrees. Mixing the two silently
// produces dates in 1970 or the year 56000, so do not change one without the
// other.
//
// SQLite requires expression defaults to be parenthesised, hence
// `sql`(unixepoch())`` rather than `sql`unixepoch()``.
//
// MONEY IS TEXT, NOT REAL. `numeric` columns (lot_size, purchase_price,
// sale_price, amount, scale) become `text`, which looks odd until you note
// that Postgres `numeric` already came back from the driver as a *string* —
// so every call site already reads `parseFloat(home.purchasePrice)` and every
// Zod validator already says `z.string()`. Keeping text preserves that
// contract exactly, and preserves exact decimal digits. Using `real` would
// change the TypeScript type at ~30 call sites and introduce binary float
// error into dollar amounts, where 0.1 + 0.2 !== 0.3 is a real bug.
// ──────────────────────────────────────────────────────────────────────────────

// ──────────────────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────────────────

export interface TemplateField {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select" | "boolean";
  options?: Array<string>;
  required?: boolean;
}

/** A single vertex of a blueprint Shape, in abstract grid units. */
export interface ShapePoint {
  x: number;
  y: number;
}

// ──────────────────────────────────────────────────────────────────────────────
// Auth tables (Better Auth core schema)
//
// Better Auth canonical table names are singular (user, session, account,
// verification). We keep plural `users`/`sessions`/etc. and let the adapter
// map Better Auth's singular model names to those tables via `usePlural: true`
// in `src/lib/auth/server.ts`.
//
// We configure Better Auth to generate UUIDs (advanced.database.generateId)
// so all `id` columns carry one id shape. On SQLite they are `text` rather
// than Postgres `uuid`, so any string would now satisfy the column type — but
// the rows migrated over from Neon carry UUID ids, and Better Auth's own
// default id format would sit oddly alongside them.
//
// Our application-specific user fields (`username`, `display_name`,
// `avatar_url`) live on this table as Better Auth `additionalFields`. The
// username is derived in a `databaseHooks.user.create.before` hook on first
// sign-in.
// ──────────────────────────────────────────────────────────────────────────────

export const users = sqliteTable("users", {
  // Better Auth writes this; we declare it NOT NULL + PK.
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  // Better Auth core fields.
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  // Our app fields.
  username: text("username").notNull().unique(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/**
 * Better Auth `session` table. One row per live session cookie.
 * Sessions cascade-delete with the user. Expired rows are swept by
 * Better Auth itself on each `getSession()` call.
 */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/**
 * Better Auth `account` table. One row per (user, oauth-provider) link
 * — e.g. a Google account connected to a Homefolio user. For email/password
 * auth this is where the password hash would live; we don't use that.
 */
export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp",
    }),
    scope: text("scope"),
    idToken: text("id_token"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("accounts_user_idx").on(t.userId),
    unique("accounts_provider_uq").on(t.providerId, t.accountId),
  ],
);

/**
 * Better Auth `verification` table. Short-lived rows used for email
 * verification, password reset, and OAuth state. Not user-cascaded — rows
 * are transient and Better Auth cleans them up by `expiresAt`.
 */
export const verifications = sqliteTable(
  "verifications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// ──────────────────────────────────────────────────────────────────────────────
// Home
//
// The single property a user has claimed. One user, one home (multi-home and
// shared access are deferred). Auto-created on first sign-in via a database
// hook in `src/lib/auth/server.ts`. All property facts are nullable — the user
// fills them in during manual setup (Slice 2) or via property data API
// (Slice 12). Archive fields (soldAt, salePrice) are set when the user marks
// the home as sold (Slice 16).
// ──────────────────────────────────────────────────────────────────────────────

export const homes = sqliteTable(
  "homes",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" })
      .unique(),
    name: text("name"),
    address: text("address"),
    yearBuilt: integer("year_built"),
    sqft: integer("sqft"),
    lotSize: text("lot_size"),
    bedCount: integer("bed_count"),
    bathCount: integer("bath_count"),
    purchasePrice: text("purchase_price"),
    purchaseDate: integer("purchase_date", { mode: "timestamp" }),
    soldAt: integer("sold_at", { mode: "timestamp" }),
    salePrice: text("sale_price"),
    photoStorageKey: text("photo_storage_key"),
    photoContentType: text("photo_content_type"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("homes_user_idx").on(t.userId)],
);

// ──────────────────────────────────────────────────────────────────────────────
// Room
//
// A physical space within a home. Each room has a category from a configurable
// list (Bedroom, Bathroom, Kitchen, etc.) and a user-provided name. Rooms are
// ordered by sort_order. Orphan protection: rooms cannot be deleted if they
// contain items or documents.
// ──────────────────────────────────────────────────────────────────────────────

export const rooms = sqliteTable(
  "rooms",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("rooms_home_idx").on(t.homeId)],
);

// ──────────────────────────────────────────────────────────────────────────────
// System
//
// A home system (HVAC, electrical, plumbing, water heater, etc.). Systems can
// have sub-units (e.g., "Upstairs Unit", "Downstairs Unit" for HVAC). Orphan
// protection: systems cannot be deleted if they contain sub-units or items.
// ──────────────────────────────────────────────────────────────────────────────

export const systems = sqliteTable(
  "systems",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("systems_home_idx").on(t.homeId)],
);

// ──────────────────────────────────────────────────────────────────────────────
// System Unit
//
// A sub-unit within a system (e.g., "Upstairs Unit" for an HVAC system).
// Units belong to a system and cascade-delete with it.
// ──────────────────────────────────────────────────────────────────────────────

export const systemUnits = sqliteTable(
  "system_units",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    systemId: text("system_id")
      .notNull()
      .references(() => systems.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("system_units_system_idx").on(t.systemId)],
);

// ──────────────────────────────────────────────────────────────────────────────
// Item Template
//
// Templates define the structure for items. Built-in templates (paint, window,
// outlet, furniture, air filter) are seeded at startup and have homeId = null
// (global). Custom templates belong to a specific home. Each template has a
// `fields` JSON column that defines the schema for items created from it.
// Items snapshot the template at creation — editing a template doesn't change
// existing items.
// ──────────────────────────────────────────────────────────────────────────────

export const itemTemplates = sqliteTable(
  "item_templates",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id").references(() => homes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(),
    description: text("description"),
    fields: text("fields", { mode: "json" })
      .notNull()
      .$type<Array<TemplateField>>(),
    isBuiltIn: integer("is_built_in", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("item_templates_home_idx").on(t.homeId),
    index("item_templates_category_idx").on(t.category),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Item
//
// A physical item in the home. Items are created from templates and snapshot
// the template's fields at creation time. An item can belong to a Room, a
// System (or sub-unit), or both (dual membership). Moving an item between
// rooms generates an activity entry (placeholder for Slice 9). Orphan
// protection: items cannot be deleted if they have attached documents.
// ──────────────────────────────────────────────────────────────────────────────

export const items = sqliteTable(
  "items",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    templateId: text("template_id")
      .notNull()
      .references(() => itemTemplates.id),
    name: text("name").notNull(),
    roomId: text("room_id").references(() => rooms.id, {
      onDelete: "set null",
    }),
    systemUnitId: text("system_unit_id").references(() => systemUnits.id, {
      onDelete: "set null",
    }),
    fields: text("fields", { mode: "json" })
      .notNull()
      .$type<Record<string, unknown>>(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("items_home_idx").on(t.homeId),
    index("items_room_idx").on(t.roomId),
    index("items_system_unit_idx").on(t.systemUnitId),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Document
//
// Files uploaded by users and attached to entities (Home, Room, System, Item).
// Uses polymorphic attachment via entityType and entityId. Files are stored in
// R2 (or other providers) and referenced by storageKey. The storage provider
// is abstracted behind a module interface for future swapping.
// ──────────────────────────────────────────────────────────────────────────────

export const documents = sqliteTable(
  "documents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(), // 'home' | 'room' | 'system' | 'item'
    entityId: text("entity_id").notNull(),
    type: text("type").notNull(), // 'receipt' | 'image' | 'manual' | 'warranty' | 'contract' | 'other'
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    notes: text("notes"),
    amount: text("amount"), // Only used for receipts
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("documents_home_idx").on(t.homeId),
    index("documents_entity_idx").on(t.entityType, t.entityId),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Activity
//
// A chronological log of events in the home. Each activity has a type from a
// fixed list (maintenance, purchase, improvement, repair, inspection, other),
// a timestamp, and a description. Activities can optionally link to a Room,
// System, or Item via entityType/entityId (polymorphic). Users can manually
// create entries for things that happened outside the app or before signup.
// Auto-generation hooks fire on user actions (item creation, item movement).
// ──────────────────────────────────────────────────────────────────────────────

export const activities = sqliteTable(
  "activities",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // 'maintenance' | 'purchase' | 'improvement' | 'repair' | 'inspection' | 'other'
    timestamp: integer("timestamp", { mode: "timestamp" }).notNull(),
    description: text("description").notNull(),
    entityType: text("entity_type"), // 'room' | 'system' | 'item' | null
    entityId: text("entity_id"),
    notes: text("notes"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("activities_home_idx").on(t.homeId),
    index("activities_timestamp_idx").on(t.homeId, t.timestamp),
    index("activities_entity_idx").on(t.entityType, t.entityId),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Floor
//
// A named level of the home within the Blueprint (Basement, Ground, Upstairs).
// Floor is purely a spatial/blueprint concept — it lives here, never on the
// Room. Floors are ordered by sort_order. `scale` is reserved (nullable) for a
// future real-world-measurement feature; v1 treats the grid as abstract. Blueprint
// shapes belong to a floor and cascade-delete with it (shapes table added in a
// later slice).
// ──────────────────────────────────────────────────────────────────────────────

export const floors = sqliteTable(
  "floors",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    // Reserved: grid-units-per-real-world-unit. Null = abstract grid (v1).
    scale: text("scale"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("floors_home_idx").on(t.homeId)],
);

// ──────────────────────────────────────────────────────────────────────────────
// Shape
//
// A region drawn on one Floor of the Blueprint, stored as an array of polygon
// vertices in abstract grid units (supports L-shapes, not just rectangles). A
// Shape optionally links 1:1 to a Room: `room_id` is nullable, with a partial
// unique index so at most one Shape references a given Room. `ON DELETE SET
// NULL` means deleting a Room leaves its Shape in place but unlinked. Shapes
// cascade-delete with their Floor.
// ──────────────────────────────────────────────────────────────────────────────

export const shapes = sqliteTable(
  "shapes",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    floorId: text("floor_id")
      .notNull()
      .references(() => floors.id, { onDelete: "cascade" }),
    roomId: text("room_id").references(() => rooms.id, {
      onDelete: "set null",
    }),
    points: text("points", { mode: "json" })
      .notNull()
      .$type<Array<ShapePoint>>(),
    label: text("label"),
    color: text("color"),
    z: integer("z").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("shapes_home_idx").on(t.homeId),
    index("shapes_floor_idx").on(t.floorId),
    // 1 Room ↔ 1 Shape: a room can be referenced by at most one shape. Partial
    // so multiple unlinked (null room_id) shapes are still allowed. SQLite
    // supports partial indexes, so this survives the migration unchanged.
    //
    // The predicate is written as a bare column name rather than `${t.roomId}`
    // because drizzle renders a column reference with its table qualifier,
    // and SQLite rejects a qualified name inside CREATE INDEX ... WHERE.
    uniqueIndex("shapes_room_uq")
      .on(t.roomId)
      .where(sql`room_id is not null`),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Maintenance task
//
// A recurring chore ("replace the furnace filter every 90 days"). Optionally
// attached to a Room, System or Item (polymorphic, like activities; null means
// the whole home, e.g. "clean the gutters"). The schedule is interval-based:
// marking a task done sets last_done_at and rolls next_due_at forward by
// interval_days, and logs a "maintenance" activity. next_due_at is stored (not
// computed in SQL) so "what's due" is a single indexed range query.
//
// Added in migration 0001 as a brand-new table — purely additive, no existing
// table or row is touched.
// ──────────────────────────────────────────────────────────────────────────────

export const maintenanceTasks = sqliteTable(
  "maintenance_tasks",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    homeId: text("home_id")
      .notNull()
      .references(() => homes.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    entityType: text("entity_type"), // 'room' | 'system' | 'item' | null (whole home)
    entityId: text("entity_id"),
    intervalDays: integer("interval_days").notNull(),
    lastDoneAt: integer("last_done_at", { mode: "timestamp" }),
    nextDueAt: integer("next_due_at", { mode: "timestamp" }).notNull(),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("maintenance_home_due_idx").on(t.homeId, t.nextDueAt),
    index("maintenance_entity_idx").on(t.entityType, t.entityId),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Relations
// ──────────────────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many, one }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
  home: one(homes, { fields: [users.id], references: [homes.userId] }),
  documents: many(documents),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const homesRelations = relations(homes, ({ one, many }) => ({
  user: one(users, { fields: [homes.userId], references: [users.id] }),
  rooms: many(rooms),
  systems: many(systems),
  items: many(items),
  itemTemplates: many(itemTemplates),
  documents: many(documents),
  activities: many(activities),
  floors: many(floors),
  shapes: many(shapes),
  maintenanceTasks: many(maintenanceTasks),
}));

export const maintenanceTasksRelations = relations(
  maintenanceTasks,
  ({ one }) => ({
    home: one(homes, {
      fields: [maintenanceTasks.homeId],
      references: [homes.id],
    }),
  }),
);

export const floorsRelations = relations(floors, ({ one, many }) => ({
  home: one(homes, { fields: [floors.homeId], references: [homes.id] }),
  shapes: many(shapes),
}));

export const shapesRelations = relations(shapes, ({ one }) => ({
  home: one(homes, { fields: [shapes.homeId], references: [homes.id] }),
  floor: one(floors, { fields: [shapes.floorId], references: [floors.id] }),
  room: one(rooms, { fields: [shapes.roomId], references: [rooms.id] }),
}));

export const roomsRelations = relations(rooms, ({ one, many }) => ({
  home: one(homes, { fields: [rooms.homeId], references: [homes.id] }),
  items: many(items),
}));

export const systemsRelations = relations(systems, ({ one, many }) => ({
  home: one(homes, { fields: [systems.homeId], references: [homes.id] }),
  units: many(systemUnits),
}));

export const systemUnitsRelations = relations(systemUnits, ({ one, many }) => ({
  system: one(systems, {
    fields: [systemUnits.systemId],
    references: [systems.id],
  }),
  items: many(items),
}));

export const itemTemplatesRelations = relations(
  itemTemplates,
  ({ one, many }) => ({
    home: one(homes, {
      fields: [itemTemplates.homeId],
      references: [homes.id],
    }),
    items: many(items),
  }),
);

export const itemsRelations = relations(items, ({ one }) => ({
  home: one(homes, { fields: [items.homeId], references: [homes.id] }),
  template: one(itemTemplates, {
    fields: [items.templateId],
    references: [itemTemplates.id],
  }),
  room: one(rooms, { fields: [items.roomId], references: [rooms.id] }),
  systemUnit: one(systemUnits, {
    fields: [items.systemUnitId],
    references: [systemUnits.id],
  }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  home: one(homes, { fields: [documents.homeId], references: [homes.id] }),
  uploader: one(users, {
    fields: [documents.uploadedBy],
    references: [users.id],
  }),
}));

export const activitiesRelations = relations(activities, ({ one }) => ({
  home: one(homes, { fields: [activities.homeId], references: [homes.id] }),
  creator: one(users, {
    fields: [activities.createdBy],
    references: [users.id],
  }),
}));
