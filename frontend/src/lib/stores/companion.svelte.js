import { fetchCompanionStatus, sendCompanionChat } from '#lib/companionApi.js';
import { libraryStore } from './library.svelte.js';
import {
	appendMessageToThread,
	buildCompanionChatPayload,
	clearThreadWithConfirmation,
	createCheckpointSnapshot,
	getThreadForGame,
	prepareRetryMessages,
	setThreadPreferences
} from './companionContext.js';

/**
 * @typedef {import('./storageAdapter.js').HintLevel} HintLevel
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 * @typedef {import('./storageAdapter.js').SpoilerMode} SpoilerMode
 */

let isStreaming = $state(false);
/** @type {number | null} */
let streamingGameId = $state(null);
let streamingContent = $state('');
/** @type {string | null} */
let companionError = $state(null);
/** @type {Record<string, any> | null} */
let statusInfo = $state(null);
/** @type {Record<string, any> | null} */
let lastUsage = $state(null);

let activeRequestSeq = 0;
/** @type {AbortController | null} */
let activeController = null;
/** @type {Map<number, number>} */
const clearEpochs = new Map();

/** @param {string} prefix */
function makeOpId(prefix) {
	return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Fetch non-secret companion configuration/budget status.
 */
async function refreshStatus() {
	try {
		statusInfo = await fetchCompanionStatus();
		return statusInfo;
	} catch (err) {
		companionError = err instanceof Error ? err.message : 'Unable to check companion status.';
		return null;
	}
}

/**
 * @param {number} gameId
 */
function getThread(gameId) {
	return getThreadForGame(libraryStore.conversations, gameId);
}

/**
 * @param {number} gameId
 * @param {{ spoilerMode?: SpoilerMode, hintLevel?: HintLevel }} prefs
 */
async function setPreferences(gameId, prefs) {
	const next = setThreadPreferences(libraryStore.conversations, gameId, prefs);
	const updatedThread = getThreadForGame(next, gameId);
	return libraryStore.commitConversations(next, [
		{
			opId: makeOpId('conv_prefs'),
			type: 'upsert_conversation_prefs',
			igdbId: gameId,
			spoilerMode: updatedThread.spoilerMode,
			hintLevel: updatedThread.hintLevel,
			createdAt: new Date().toISOString()
		}
	]);
}

/**
 * @param {number} gameId
 * @param {{ confirm?: boolean }} [options]
 */
async function clearConversation(gameId, options = {}) {
	if (streamingGameId === gameId) {
		stopGenerating();
	}
	const result = clearThreadWithConfirmation(libraryStore.conversations, gameId, options);
	if (!result.ok) {
		return {
			ok: false,
			requiresConfirmation: result.requiresConfirmation,
			messageCount: result.messageCount,
			error: null
		};
	}
	clearEpochs.set(gameId, (clearEpochs.get(gameId) ?? 0) + 1);
	const saved = await libraryStore.commitConversations(result.conversations, [
		{
			opId: makeOpId('clear_conv'),
			type: 'clear_conversation',
			igdbId: gameId,
			createdAt: new Date().toISOString()
		}
	]);
	return {
		ok: saved.ok,
		requiresConfirmation: false,
		messageCount: result.messageCount,
		error: saved.error
	};
}

function stopGenerating() {
	activeRequestSeq += 1;
	activeController?.abort();
	activeController = null;
	isStreaming = false;
	streamingGameId = null;
	streamingContent = '';
}

/**
 * Execute a companion chat turn for a specific game, protecting against stale
 * responses when switching games and persisting only completed (or explicitly
 * marked incomplete) assistant responses.
 * @param {LibraryEntry} game
 * @param {import('./storageAdapter.js').ConversationThread} thread
 * @param {import('./storageAdapter.js').CheckpointSnapshot | null} snapshot
 */
async function dispatchTurn(game, thread, snapshot) {
	activeController?.abort();
	activeController = new AbortController();
	const seq = ++activeRequestSeq;
	const turnClearEpoch = clearEpochs.get(game.id) ?? 0;

	isStreaming = true;
	streamingGameId = game.id;
	streamingContent = '';
	companionError = null;

	const payload = buildCompanionChatPayload(game, libraryStore.checkpoints, thread, {
		stream: true
	});

	try {
		const result = await sendCompanionChat(payload, {
			signal: activeController.signal,
			onDelta: (chunk) => {
				if (seq !== activeRequestSeq) return;
				streamingContent += chunk;
			},
			onUsage: (usage) => {
				if (seq !== activeRequestSeq) return;
				lastUsage = usage;
			}
		});

		if (seq !== activeRequestSeq) return;
		if ((clearEpochs.get(game.id) ?? 0) !== turnClearEpoch) return;

		if (result.content.trim()) {
			const appended = appendMessageToThread(libraryStore.conversations, game.id, {
				role: 'assistant',
				content: result.content,
				model: result.model,
				incomplete: Boolean(result.incomplete),
				spoilerFlagged: Boolean(result.spoilerFlagged),
				groundingStatus: result.groundingStatus ?? null,
				groundingNote: result.groundingNote ?? null,
				citations: Array.isArray(result.citations) ? result.citations : [],
				checkpointSnapshot: snapshot
			});
			await libraryStore.commitConversations(appended.conversations, [
				{
					opId: makeOpId('msg'),
					type: 'append_message',
					igdbId: game.id,
					spoilerMode: thread.spoilerMode,
					hintLevel: thread.hintLevel,
					message: appended.message,
					createdAt: new Date().toISOString()
				}
			]);
		}

		if (result.error) {
			companionError = result.error;
		}
	} catch (err) {
		if (err instanceof DOMException && err.name === 'AbortError') {
			return;
		}
		if (seq !== activeRequestSeq) return;
		companionError = err instanceof Error ? err.message : 'Companion request failed.';
	} finally {
		if (seq === activeRequestSeq) {
			isStreaming = false;
			streamingGameId = null;
			streamingContent = '';
			activeController = null;
		}
	}
}

/**
 * Send a new user message in the selected game's conversation.
 * @param {LibraryEntry} game
 * @param {string} rawContent
 */
async function sendMessage(game, rawContent) {
	const trimmed = rawContent.trim();
	if (!trimmed) return { ok: false, error: 'Message cannot be empty.' };

	const latestCp = libraryStore.getLatestCheckpoint(game.id);
	const snapshot = createCheckpointSnapshot(latestCp);

	const appended = appendMessageToThread(libraryStore.conversations, game.id, {
		role: 'user',
		content: trimmed,
		checkpointSnapshot: snapshot
	});
	const thread = getThreadForGame(appended.conversations, game.id);
	await libraryStore.commitConversations(appended.conversations, [
		{
			opId: makeOpId('msg'),
			type: 'append_message',
			igdbId: game.id,
			spoilerMode: thread.spoilerMode,
			hintLevel: thread.hintLevel,
			message: appended.message,
			createdAt: new Date().toISOString()
		}
	]);

	await dispatchTurn(game, thread, snapshot);
	return { ok: true, error: companionError };
}

/**
 * Retry or regenerate the last assistant response without duplicating the user prompt.
 * @param {LibraryEntry} game
 */
async function retryLast(game) {
	const thread = getThread(game.id);
	const retry = prepareRetryMessages(thread.messages);
	if (!retry.ok) {
		return { ok: false, error: 'Nothing to retry.' };
	}

	const updatedConversations = {
		...libraryStore.conversations,
		[String(game.id)]: {
			...thread,
			messages: retry.nextMessages
		}
	};
	await libraryStore.commitConversations(updatedConversations);

	const latestCp = libraryStore.getLatestCheckpoint(game.id);
	const snapshot = createCheckpointSnapshot(latestCp);
	await dispatchTurn(game, getThreadForGame(updatedConversations, game.id), snapshot);
	return { ok: true, error: companionError };
}

function clearError() {
	companionError = null;
}

function resetSessionState() {
	stopGenerating();
	companionError = null;
	lastUsage = null;
}

export const companionStore = {
	get isStreaming() {
		return isStreaming;
	},
	get streamingGameId() {
		return streamingGameId;
	},
	get streamingContent() {
		return streamingContent;
	},
	get error() {
		return companionError;
	},
	get statusInfo() {
		return statusInfo;
	},
	get lastUsage() {
		return lastUsage;
	},
	refreshStatus,
	getThread,
	setPreferences,
	clearConversation,
	sendMessage,
	retryLast,
	stopGenerating,
	resetSessionState,
	clearError
};
