import { pgTable, text, timestamp, uuid, primaryKey, index, jsonb, json, integer } from 'drizzle-orm/pg-core';

/** People who can sign in. staff: draft42, sees every site. client: sees the sites they're a member of. */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(), // stored lowercased
  name: text('name'),
  role: text('role', { enum: ['staff', 'client'] }).notNull().default('client'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});

/** A client website the editor can work on. */
export const sites = pgTable('sites', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  repoOwner: text('repo_owner').notNull(),
  repoName: text('repo_name').notNull(),
  branch: text('branch').notNull().default('main'),
  /** The live site, e.g. https://pesu-trident.vercel.app. Previews load from {siteUrl}/preview/... */
  siteUrl: text('site_url').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable('memberships', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.siteId] })]);

/** One-time sign-in links. Only a hash of the token is stored. */
export const loginTokens = pgTable('login_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('login_tokens_user_idx').on(t.userId)]);

/** Signed-in sessions. Only a hash of the cookie value is stored. */
export const sessions = pgTable('sessions', {
  idHash: text('id_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('sessions_user_idx').on(t.userId)]);

export type User = typeof users.$inferSelect;
export type SiteRow = typeof sites.$inferSelect;

/** Each person's work in progress on a site: the changed content files and the chat so far. One per person per site. */
export const drafts = pgTable('drafts', {
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // json, not jsonb: jsonb reorders object keys, which would reshuffle every content file on publish
  files: json('files').notNull().default({}),
  /** { api, transcript }: the Claude conversation and what the chat panel shows. */
  messages: json('messages').notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.siteId, t.userId] })]);

/** Every publish and undo: one commit each on the site's branch. */
export const publishes = pgTable('publishes', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  kind: text('kind', { enum: ['publish', 'undo'] }).notNull(),
  commitSha: text('commit_sha').notNull(),
  parentSha: text('parent_sha').notNull(),
  summary: text('summary').notNull(),
  changes: jsonb('changes').notNull(),
  /** Repo paths this commit changed. */
  files: jsonb('files').$type<string[]>().notNull(),
  /** For an undo: the publish it reverses. */
  undoes: uuid('undoes'),
  /** For a publish that was undone: the undo that reversed it. */
  undoneBy: uuid('undone_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('publishes_site_idx').on(t.siteId, t.createdAt)]);

/** Claude API usage, per call, so cost can be tracked per site. */
export const usage = pgTable('usage', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
  cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('usage_site_idx').on(t.siteId, t.createdAt)]);

export type Publish = typeof publishes.$inferSelect;
