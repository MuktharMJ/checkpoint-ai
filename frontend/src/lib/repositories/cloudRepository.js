/**
 * RLS-scoped Supabase PostgreSQL repository layer.
 * All user-owned reads/writes run through the authenticated user's Supabase client.
 * Shared `public.games` catalog upserts are delegated exclusively to FastAPI.
 */

import { syncGameCatalog } from '#lib/api.js';
import {
	MAX_CONVERSATION_MESSAGES,
	VALID_HINT_LEVELS,
	VALID_SPOILER_MODES,
	VALID_STATUSES
} from '#lib/stores/storageAdapter.js';

const PAGE_SIZE = 500;

/**
 * @typedef {import('#lib/stores/storageAdapter.js').LibraryEntry} LibraryEntry
 * @typedef {import('#lib/stores/storageAdapter.js').Checkpoint} Checkpoint
 * @typedef {import('#lib/stores/storageAdapter.js').ConversationThread} ConversationThread
 * @typedef {import('#lib/stores/storageAdapter.js').ConversationMessage} ConversationMessage
 */

/**
 * Paginate a Supabase query to prevent silent truncation on large datasets.
 * @param {(from: number, to: number) => Promise<{ data: any[] | null, error: any }>} fetchPage
 * @returns {Promise<any[]>}
 */
export async function fetchAllPaginated(fetchPage) {
	/** @type {any[]} */
	const all = [];
	let offset = 0;

	while (true) {
		const { data, error } = await fetchPage(offset, offset + PAGE_SIZE - 1);
		if (error) {
			throw new Error(error.message || 'Database query failed.');
		}
		const rows = Array.isArray(data) ? data : [];
		all.push(...rows);
		if (rows.length < PAGE_SIZE) {
			break;
		}
		offset += PAGE_SIZE;
	}

	return all;
}

/**
 * Load all cloud records for an authenticated user (RLS-enforced).
 * @param {any} supabase
 * @param {string} userId
 */
export async function loadCloudState(supabase, userId) {
	const [userGameRows, checkpointRows, conversationRows, messageRows, prefsResult] =
		await Promise.all([
			fetchAllPaginated((from, to) =>
				supabase
					.from('user_games')
					.select(
						'id, user_id, igdb_id, status, added_at, updated_at, games (igdb_id, name, slug, cover_url, cover_url_2x, release_date, release_year, genres, platforms, summary, igdb_url)'
					)
					.eq('user_id', userId)
					.order('updated_at', { ascending: false })
					.range(from, to)
			),
			fetchAllPaginated((from, to) =>
				supabase
					.from('checkpoints')
					.select(
						'id, user_id, user_game_id, igdb_id, client_id, chapter, mission, location, note, created_at, updated_at'
					)
					.eq('user_id', userId)
					.order('created_at', { ascending: false })
					.range(from, to)
			),
			fetchAllPaginated((from, to) =>
				supabase
					.from('conversations')
					.select('id, user_id, user_game_id, igdb_id, spoiler_mode, hint_level, updated_at')
					.eq('user_id', userId)
					.range(from, to)
			),
			fetchAllPaginated((from, to) =>
				supabase
					.from('conversation_messages')
					.select(
						'id, conversation_id, user_id, client_id, role, content, model, incomplete, spoiler_flagged, grounding_status, grounding_note, citations, checkpoint_snapshot, created_at'
					)
					.eq('user_id', userId)
					.order('created_at', { ascending: true })
					.order('id', { ascending: true })
					.range(from, to)
			),
			supabase
				.from('user_preferences')
				.select('theme, default_spoiler_mode, default_hint_level')
				.eq('user_id', userId)
				.maybeSingle()
		]);

	if (prefsResult?.error) {
		throw new Error(prefsResult.error.message || 'Unable to load user preferences.');
	}

	/** @type {LibraryEntry[]} */
	const entries = [];
	/** @type {Map<number, string>} */
	const userGameIdByIgdb = new Map();

	for (const row of userGameRows) {
		const meta = Array.isArray(row.games) ? row.games[0] : row.games;
		if (!meta || typeof row.igdb_id !== 'number') continue;
		userGameIdByIgdb.set(row.igdb_id, row.id);
		entries.push({
			id: row.igdb_id,
			name: meta.name,
			slug: meta.slug ?? null,
			cover_url: meta.cover_url ?? null,
			cover_url_2x: meta.cover_url_2x ?? null,
			release_date: meta.release_date ?? null,
			release_year: typeof meta.release_year === 'number' ? meta.release_year : null,
			genres: Array.isArray(meta.genres) ? meta.genres : [],
			platforms: Array.isArray(meta.platforms) ? meta.platforms : [],
			summary: meta.summary ?? null,
			igdb_url: meta.igdb_url ?? null,
			status: VALID_STATUSES.includes(row.status) ? row.status : 'backlog',
			addedAt: row.added_at,
			updatedAt: row.updated_at
		});
	}

	/** @type {Checkpoint[]} */
	const checkpoints = checkpointRows.map((row) => ({
		id: row.client_id || row.id,
		gameId: row.igdb_id,
		chapter: row.chapter ?? null,
		mission: row.mission ?? null,
		location: row.location ?? null,
		note: row.note ?? null,
		createdAt: row.created_at,
		updatedAt: row.updated_at
	}));

	/** @type {Map<string, number>} */
	const igdbByConvId = new Map();
	/** @type {Record<string, ConversationThread>} */
	const conversations = {};

	for (const conv of conversationRows) {
		igdbByConvId.set(conv.id, conv.igdb_id);
		conversations[String(conv.igdb_id)] = {
			gameId: conv.igdb_id,
			spoilerMode: VALID_SPOILER_MODES.includes(conv.spoiler_mode) ? conv.spoiler_mode : 'strict',
			hintLevel: VALID_HINT_LEVELS.includes(conv.hint_level) ? conv.hint_level : 'nudge',
			messages: []
		};
	}

	for (const msg of messageRows) {
		const gameId = igdbByConvId.get(msg.conversation_id);
		if (gameId === undefined) continue;
		const thread = conversations[String(gameId)];
		if (!thread) continue;
		/** @type {ConversationMessage} */
		const mapped = {
			id: msg.client_id || msg.id,
			role: msg.role === 'assistant' ? 'assistant' : 'user',
			content: msg.content,
			createdAt: msg.created_at,
			model: msg.model ?? null,
			incomplete: Boolean(msg.incomplete),
			spoilerFlagged: Boolean(msg.spoiler_flagged),
			groundingStatus: msg.grounding_status ?? null,
			groundingNote: msg.grounding_note ?? null,
			citations: Array.isArray(msg.citations) ? msg.citations : [],
			checkpointSnapshot: msg.checkpoint_snapshot ?? null
		};
		thread.messages.push(mapped);
	}

	for (const key of Object.keys(conversations)) {
		if (conversations[key].messages.length > MAX_CONVERSATION_MESSAGES) {
			conversations[key].messages = conversations[key].messages.slice(-MAX_CONVERSATION_MESSAGES);
		}
	}

	return {
		entries,
		checkpoints,
		conversations,
		userGameIdByIgdb,
		preferences: prefsResult?.data ?? null
	};
}

/**
 * Ensure `public.games` exists via trusted FastAPI catalog endpoint, then
 * idempotently upsert `public.user_games` under RLS.
 * @param {any} supabase
 * @param {string} userId
 * @param {{ igdbId: number, status: string, addedAt?: string, updatedAt?: string }} input
 * @param {{ syncCatalogFn?: typeof syncGameCatalog }} [options]
 * @returns {Promise<string>} user_game_id UUID
 */
export async function upsertUserGameCloud(supabase, userId, input, options = {}) {
	const syncCatalog = options.syncCatalogFn ?? syncGameCatalog;
	await syncCatalog(input.igdbId);

	const { data, error } = await supabase
		.from('user_games')
		.upsert(
			{
				user_id: userId,
				igdb_id: input.igdbId,
				status: input.status,
				added_at: input.addedAt ?? new Date().toISOString(),
				updated_at: input.updatedAt ?? new Date().toISOString()
			},
			{ onConflict: 'user_id,igdb_id' }
		)
		.select('id')
		.single();

	if (error || !data?.id) {
		throw new Error(error?.message || 'Unable to save game to cloud library.');
	}
	return data.id;
}

/**
 * @param {any} supabase
 * @param {string} userId
 * @param {number} igdbId
 */
export async function deleteUserGameCloud(supabase, userId, igdbId) {
	const { error } = await supabase
		.from('user_games')
		.delete()
		.eq('user_id', userId)
		.eq('igdb_id', igdbId);
	if (error) {
		throw new Error(error.message || 'Unable to delete game from cloud library.');
	}
}

/**
 * Resolve `user_games.id` for `(userId, igdbId)` if not already cached.
 * @param {any} supabase
 * @param {string} userId
 * @param {number} igdbId
 * @returns {Promise<string>}
 */
async function resolveUserGameId(supabase, userId, igdbId) {
	const { data, error } = await supabase
		.from('user_games')
		.select('id')
		.eq('user_id', userId)
		.eq('igdb_id', igdbId)
		.maybeSingle();

	if (error) {
		throw new Error(error.message || 'Unable to resolve library entry in cloud.');
	}
	if (!data?.id) {
		throw new Error('Library entry no longer exists in cloud.');
	}
	return data.id;
}

/**
 * Idempotently upsert a checkpoint (preserving `created_at` on edits).
 * @param {any} supabase
 * @param {string} userId
 * @param {Checkpoint} checkpoint
 * @param {string | null} [cachedUserGameId]
 */
export async function upsertCheckpointCloud(supabase, userId, checkpoint, cachedUserGameId = null) {
	const userGameId =
		cachedUserGameId || (await resolveUserGameId(supabase, userId, checkpoint.gameId));

	const { error } = await supabase.from('checkpoints').upsert(
		{
			user_id: userId,
			user_game_id: userGameId,
			igdb_id: checkpoint.gameId,
			client_id: checkpoint.id,
			chapter: checkpoint.chapter,
			mission: checkpoint.mission,
			location: checkpoint.location,
			note: checkpoint.note,
			created_at: checkpoint.createdAt,
			updated_at: checkpoint.updatedAt
		},
		{ onConflict: 'user_id,client_id' }
	);

	if (error) {
		throw new Error(error.message || 'Unable to save checkpoint to cloud.');
	}
}

/**
 * Delete a checkpoint by `client_id` (or `id` fallback).
 * @param {any} supabase
 * @param {string} userId
 * @param {string} checkpointId
 */
export async function deleteCheckpointCloud(supabase, userId, checkpointId) {
	const { error } = await supabase
		.from('checkpoints')
		.delete()
		.eq('user_id', userId)
		.eq('client_id', checkpointId);

	if (error) {
		throw new Error(error.message || 'Unable to delete checkpoint from cloud.');
	}
}

/**
 * Upsert per-game conversation preferences and return `conversations.id`.
 * @param {any} supabase
 * @param {string} userId
 * @param {{ igdbId: number, spoilerMode: string, hintLevel: string }} input
 * @param {string | null} [cachedUserGameId]
 * @returns {Promise<string>}
 */
export async function upsertConversationCloud(supabase, userId, input, cachedUserGameId = null) {
	const userGameId = cachedUserGameId || (await resolveUserGameId(supabase, userId, input.igdbId));

	const { data, error } = await supabase
		.from('conversations')
		.upsert(
			{
				user_id: userId,
				user_game_id: userGameId,
				igdb_id: input.igdbId,
				spoiler_mode: input.spoilerMode,
				hint_level: input.hintLevel
			},
			{ onConflict: 'user_id,igdb_id' }
		)
		.select('id')
		.single();

	if (error || !data?.id) {
		throw new Error(error?.message || 'Unable to save conversation settings to cloud.');
	}
	return data.id;
}

/**
 * Idempotently append a conversation message (`onConflict: user_id,client_id`).
 * @param {any} supabase
 * @param {string} userId
 * @param {{ igdbId: number, spoilerMode: string, hintLevel: string, message: ConversationMessage }} input
 */
export async function appendConversationMessageCloud(supabase, userId, input) {
	const conversationId = await upsertConversationCloud(supabase, userId, {
		igdbId: input.igdbId,
		spoilerMode: input.spoilerMode,
		hintLevel: input.hintLevel
	});

	const { error } = await supabase.from('conversation_messages').upsert(
		{
			conversation_id: conversationId,
			user_id: userId,
			client_id: input.message.id,
			role: input.message.role,
			content: input.message.content,
			model: input.message.model,
			incomplete: Boolean(input.message.incomplete),
			spoiler_flagged: Boolean(input.message.spoilerFlagged),
			grounding_status: input.message.groundingStatus ?? null,
			grounding_note: input.message.groundingNote ?? null,
			citations: Array.isArray(input.message.citations) ? input.message.citations : [],
			checkpoint_snapshot: input.message.checkpointSnapshot,
			created_at: input.message.createdAt
		},
		{ onConflict: 'user_id,client_id' }
	);

	if (error) {
		throw new Error(error.message || 'Unable to save conversation message to cloud.');
	}
}

/**
 * Clear all messages in a game's cloud conversation without deleting the thread settings.
 * @param {any} supabase
 * @param {string} userId
 * @param {number} igdbId
 */
export async function clearConversationMessagesCloud(supabase, userId, igdbId) {
	const { data: conv, error: findErr } = await supabase
		.from('conversations')
		.select('id')
		.eq('user_id', userId)
		.eq('igdb_id', igdbId)
		.maybeSingle();

	if (findErr) {
		throw new Error(findErr.message || 'Unable to look up cloud conversation.');
	}
	if (!conv?.id) return;

	const { error } = await supabase
		.from('conversation_messages')
		.delete()
		.eq('user_id', userId)
		.eq('conversation_id', conv.id);

	if (error) {
		throw new Error(error.message || 'Unable to clear cloud conversation messages.');
	}
}
