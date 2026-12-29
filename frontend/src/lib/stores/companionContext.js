/**
 * Pure conversation management, backend payload construction, and suggested
 * prompt helpers for the Spoiler-Aware AI Companion.
 */

import { buildCheckpointContext } from './checkpointContext.js';
import {
	MAX_CONVERSATION_MESSAGES,
	VALID_HINT_LEVELS,
	VALID_SPOILER_MODES
} from './storageAdapter.js';

export const BACKEND_CONTEXT_MESSAGE_LIMIT = 12;

/**
 * @typedef {import('./storageAdapter.js').Checkpoint} Checkpoint
 * @typedef {import('./storageAdapter.js').CheckpointSnapshot} CheckpointSnapshot
 * @typedef {import('./storageAdapter.js').ConversationMessage} ConversationMessage
 * @typedef {import('./storageAdapter.js').ConversationThread} ConversationThread
 * @typedef {import('./storageAdapter.js').HintLevel} HintLevel
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 * @typedef {import('./storageAdapter.js').SpoilerMode} SpoilerMode
 */

/**
 * @param {Set<string>} [existingIds]
 * @returns {string}
 */
export function generateMessageId(existingIds = new Set()) {
	for (let attempt = 0; attempt < 5; attempt += 1) {
		const candidate =
			typeof globalThis.crypto?.randomUUID === 'function'
				? `msg_${globalThis.crypto.randomUUID()}`
				: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
		if (!existingIds.has(candidate)) return candidate;
	}
	return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Return the thread for a specific game, or a default thread shape.
 * @param {Record<string, ConversationThread>} conversations
 * @param {number} gameId
 * @returns {ConversationThread}
 */
export function getThreadForGame(conversations, gameId) {
	const existing = conversations[String(gameId)];
	if (existing) return existing;
	return {
		gameId,
		spoilerMode: 'strict',
		hintLevel: 'nudge',
		messages: []
	};
}

/**
 * Create a checkpoint snapshot for attaching to a conversation message.
 * @param {Checkpoint | null} checkpoint
 * @returns {CheckpointSnapshot | null}
 */
export function createCheckpointSnapshot(checkpoint) {
	if (!checkpoint) return null;
	return {
		id: checkpoint.id,
		recordedAt: checkpoint.createdAt,
		chapter: checkpoint.chapter,
		mission: checkpoint.mission,
		location: checkpoint.location
	};
}

/**
 * Append a message to a game's isolated conversation thread, enforcing limits.
 * @param {Record<string, ConversationThread>} conversations
 * @param {number} gameId
 * @param {{
 *   role: 'user' | 'assistant',
 *   content: string,
 *   model?: string | null,
 *   incomplete?: boolean,
 *   spoilerFlagged?: boolean,
 *   groundingStatus?: string | null,
 *   groundingNote?: string | null,
 *   citations?: Array<Record<string, any>>,
 *   checkpointSnapshot?: CheckpointSnapshot | null,
 *   createdAt?: string
 * }} input
 * @returns {{ conversations: Record<string, ConversationThread>, message: any }}
 */
export function appendMessageToThread(conversations, gameId, input) {
	const thread = getThreadForGame(conversations, gameId);
	const existingIds = new Set(thread.messages.map((m) => m.id));
	/** @type {any} */
	const message = {
		id: generateMessageId(existingIds),
		role: input.role,
		content: input.content.trim(),
		createdAt: input.createdAt ?? new Date().toISOString(),
		model: input.model ?? null,
		incomplete: Boolean(input.incomplete),
		spoilerFlagged: Boolean(input.spoilerFlagged),
		groundingStatus: input.groundingStatus ?? null,
		groundingNote: input.groundingNote ?? null,
		citations: Array.isArray(input.citations) ? input.citations : [],
		checkpointSnapshot: input.checkpointSnapshot ?? null
	};

	const nextMessages = [...thread.messages, message].slice(-MAX_CONVERSATION_MESSAGES);
	return {
		message,
		conversations: {
			...conversations,
			[String(gameId)]: {
				...thread,
				messages: nextMessages
			}
		}
	};
}

/**
 * Update per-game spoiler mode and/or hint-depth preferences.
 * @param {Record<string, ConversationThread>} conversations
 * @param {number} gameId
 * @param {{ spoilerMode?: SpoilerMode, hintLevel?: HintLevel }} prefs
 * @returns {Record<string, ConversationThread>}
 */
export function setThreadPreferences(conversations, gameId, prefs) {
	const thread = getThreadForGame(conversations, gameId);
	const spoilerMode =
		prefs.spoilerMode && VALID_SPOILER_MODES.includes(prefs.spoilerMode)
			? prefs.spoilerMode
			: thread.spoilerMode;
	const hintLevel =
		prefs.hintLevel && VALID_HINT_LEVELS.includes(prefs.hintLevel)
			? prefs.hintLevel
			: thread.hintLevel;

	return {
		...conversations,
		[String(gameId)]: {
			...thread,
			spoilerMode,
			hintLevel
		}
	};
}

/**
 * Clear a game's conversation history, requiring explicit confirmation when messages exist.
 * @param {Record<string, ConversationThread>} conversations
 * @param {number} gameId
 * @param {{ confirm?: boolean }} [options]
 */
export function clearThreadWithConfirmation(conversations, gameId, options = {}) {
	const thread = getThreadForGame(conversations, gameId);
	const messageCount = thread.messages.length;
	if (messageCount > 0 && !options.confirm) {
		return {
			ok: false,
			requiresConfirmation: true,
			messageCount,
			conversations
		};
	}

	return {
		ok: true,
		requiresConfirmation: false,
		messageCount,
		conversations: {
			...conversations,
			[String(gameId)]: {
				...thread,
				messages: []
			}
		}
	};
}

/**
 * Prepare messages for retrying/regenerating the last assistant turn without
 * creating duplicate user messages.
 * @param {ConversationMessage[]} messages
 * @returns {{ ok: boolean, nextMessages: ConversationMessage[], lastUserPrompt: string | null }}
 */
export function prepareRetryMessages(messages) {
	if (messages.length === 0) {
		return { ok: false, nextMessages: messages, lastUserPrompt: null };
	}

	const last = messages[messages.length - 1];
	const trimmed = last.role === 'assistant' ? messages.slice(0, -1) : [...messages];
	const lastUser = [...trimmed].reverse().find((m) => m.role === 'user');

	if (!lastUser) {
		return { ok: false, nextMessages: messages, lastUserPrompt: null };
	}

	return {
		ok: true,
		nextMessages: trimmed,
		lastUserPrompt: lastUser.content
	};
}

/**
 * Build a FastAPI `/api/companion/chat` request payload using checkpointContext.js.
 * Excludes incomplete messages, system/developer roles, and other games' data.
 * @param {LibraryEntry} game
 * @param {Checkpoint[]} allCheckpoints
 * @param {ConversationThread} thread
 * @param {{ stream?: boolean }} [options]
 */
export function buildCompanionChatPayload(game, allCheckpoints, thread, options = {}) {
	const ctx = buildCheckpointContext(game, allCheckpoints, { maxRecent: 5 });

	/** @param {ReturnType<typeof buildCheckpointContext>['latestCheckpoint']} entry */
	const toBackendCp = (entry) =>
		entry
			? {
					chapter: entry.untrustedData.chapter,
					mission: entry.untrustedData.mission,
					location: entry.untrustedData.location,
					user_note: entry.untrustedData.userNote,
					recorded_at: entry.recordedAt
				}
			: null;

	const validMessages = thread.messages
		.filter(
			(m) =>
				(m.role === 'user' || m.role === 'assistant') &&
				!m.incomplete &&
				typeof m.content === 'string' &&
				m.content.trim().length > 0
		)
		.slice(-BACKEND_CONTEXT_MESSAGE_LIMIT)
		.map((m) => ({
			role: m.role,
			content: m.content.trim().slice(0, 2000)
		}));

	return {
		game: {
			id: game.id,
			name: game.name,
			release_year: game.release_year,
			genres: game.genres.slice(0, 8),
			platforms: game.platforms.map((p) => p.abbreviation || p.name).slice(0, 12),
			status: game.status
		},
		latest_checkpoint: toBackendCp(ctx.latestCheckpoint),
		recent_checkpoints: ctx.recentCheckpoints.map(toBackendCp).filter(Boolean),
		messages: validMessages,
		spoiler_mode: thread.spoilerMode,
		hint_level: thread.hintLevel,
		stream: options.stream ?? true
	};
}

/**
 * Generate suggested starter questions grounded in the latest checkpoint.
 * @param {LibraryEntry} game
 * @param {Checkpoint | null} latestCheckpoint
 * @returns {{ label: string, prompt: string }[]}
 */
export function buildSuggestedPrompts(game, latestCheckpoint) {
	if (!latestCheckpoint) {
		return [
			{
				label: 'Getting started',
				prompt: `I haven't logged a checkpoint for ${game.name} yet. Ask me where I am so you can help without spoilers.`
			},
			{
				label: 'Spoiler-free tips',
				prompt: `Give me 3 non-spoiler gameplay tips to keep in mind while playing ${game.name}.`
			}
		];
	}

	const locator =
		latestCheckpoint.chapter ||
		latestCheckpoint.mission ||
		latestCheckpoint.location ||
		'my latest checkpoint';

	return [
		{
			label: 'Recap so far',
			prompt: `Give me a concise story and context recap up to ${locator} without spoiling anything ahead.`
		},
		{
			label: 'Give me a hint',
			prompt: `I'm at ${locator}. Give me a gentle hint for what to focus on next without spoiling the solution.`
		},
		{
			label: "What's next?",
			prompt: `Based on my checkpoint at ${locator}, what are my immediate next objectives?`
		}
	];
}
