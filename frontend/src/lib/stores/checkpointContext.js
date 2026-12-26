/**
 * Pure checkpoint validation, CRUD helpers, and structured context builder
 * for the future AI companion.
 *
 * NOTE: This module builds structured data only. It does not guarantee
 * spoiler safety, does not infer progression percentages, and treats all
 * user-entered notes as untrusted data rather than instructions.
 */

import { CHECKPOINT_LIMITS } from './storageAdapter.js';

/**
 * @typedef {import('./storageAdapter.js').Checkpoint} Checkpoint
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 */

/**
 * @typedef {Object} CheckpointInput
 * @property {string | null} [chapter]
 * @property {string | null} [mission]
 * @property {string | null} [location]
 * @property {string | null} [note]
 */

/**
 * Generate a unique checkpoint ID, avoiding collisions with existing IDs.
 * @param {Set<string>} [existingIds]
 * @returns {string}
 */
export function generateCheckpointId(existingIds = new Set()) {
	for (let attempt = 0; attempt < 5; attempt += 1) {
		const candidate =
			typeof globalThis.crypto?.randomUUID === 'function'
				? `cp_${globalThis.crypto.randomUUID()}`
				: `cp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

		if (!existingIds.has(candidate)) {
			return candidate;
		}
	}
	return `cp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Validate and normalize checkpoint form input.
 * @param {CheckpointInput} input
 * @returns {{
 *   valid: boolean,
 *   error: string | null,
 *   fieldErrors: Partial<Record<'chapter' | 'mission' | 'location' | 'note', string>>,
 *   values: { chapter: string | null, mission: string | null, location: string | null, note: string | null }
 * }}
 */
export function validateCheckpointInput(input) {
	/** @type {Partial<Record<'chapter' | 'mission' | 'location' | 'note', string>>} */
	const fieldErrors = {};

	/** @param {unknown} raw */
	const clean = (raw) => (typeof raw === 'string' ? raw.trim() : '');

	const rawChapter = clean(input?.chapter);
	const rawMission = clean(input?.mission);
	const rawLocation = clean(input?.location);
	const rawNote = clean(input?.note);

	if (rawChapter.length > CHECKPOINT_LIMITS.chapter) {
		fieldErrors.chapter = `Chapter must be ${CHECKPOINT_LIMITS.chapter} characters or fewer.`;
	}
	if (rawMission.length > CHECKPOINT_LIMITS.mission) {
		fieldErrors.mission = `Mission must be ${CHECKPOINT_LIMITS.mission} characters or fewer.`;
	}
	if (rawLocation.length > CHECKPOINT_LIMITS.location) {
		fieldErrors.location = `Location must be ${CHECKPOINT_LIMITS.location} characters or fewer.`;
	}
	if (rawNote.length > CHECKPOINT_LIMITS.note) {
		fieldErrors.note = `Notes must be ${CHECKPOINT_LIMITS.note} characters or fewer.`;
	}

	const values = {
		chapter: rawChapter || null,
		mission: rawMission || null,
		location: rawLocation || null,
		note: rawNote || null
	};

	if (Object.keys(fieldErrors).length > 0) {
		return {
			valid: false,
			error: Object.values(fieldErrors)[0] ?? 'Invalid checkpoint input.',
			fieldErrors,
			values
		};
	}

	if (!values.chapter && !values.mission && !values.location && !values.note) {
		return {
			valid: false,
			error: 'Enter at least a chapter, mission, location, or note.',
			fieldErrors,
			values
		};
	}

	return { valid: true, error: null, fieldErrors: {}, values };
}

/**
 * Return all checkpoints for a game ordered chronologically (newest createdAt first).
 * @param {Checkpoint[]} checkpoints
 * @param {number} gameId
 * @returns {Checkpoint[]}
 */
export function getCheckpointsForGame(checkpoints, gameId) {
	return checkpoints
		.filter((cp) => cp.gameId === gameId)
		.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Return the latest checkpoint for a game based strictly on createdAt.
 * @param {Checkpoint[]} checkpoints
 * @param {number} gameId
 * @returns {Checkpoint | null}
 */
export function getLatestCheckpointForGame(checkpoints, gameId) {
	const list = getCheckpointsForGame(checkpoints, gameId);
	return list[0] ?? null;
}

/**
 * Create a validated checkpoint record for an existing library game.
 * @param {Checkpoint[]} checkpoints
 * @param {number} gameId
 * @param {CheckpointInput} input
 * @param {string} [nowIso]
 * @returns {{ ok: boolean, checkpoint: Checkpoint | null, checkpoints: Checkpoint[], error: string | null }}
 */
export function createCheckpointRecord(
	checkpoints,
	gameId,
	input,
	nowIso = new Date().toISOString()
) {
	const validation = validateCheckpointInput(input);
	if (!validation.valid) {
		return { ok: false, checkpoint: null, checkpoints, error: validation.error };
	}

	const existingIds = new Set(checkpoints.map((cp) => cp.id));
	/** @type {Checkpoint} */
	const checkpoint = {
		id: generateCheckpointId(existingIds),
		gameId,
		chapter: validation.values.chapter,
		mission: validation.values.mission,
		location: validation.values.location,
		note: validation.values.note,
		createdAt: nowIso,
		updatedAt: nowIso
	};

	return {
		ok: true,
		checkpoint,
		checkpoints: [checkpoint, ...checkpoints],
		error: null
	};
}

/**
 * Update an existing checkpoint while preserving its original createdAt timestamp.
 * @param {Checkpoint[]} checkpoints
 * @param {string} checkpointId
 * @param {CheckpointInput} input
 * @param {string} [nowIso]
 * @returns {{ ok: boolean, checkpoint: Checkpoint | null, checkpoints: Checkpoint[], error: string | null }}
 */
export function updateCheckpointRecord(
	checkpoints,
	checkpointId,
	input,
	nowIso = new Date().toISOString()
) {
	const existing = checkpoints.find((cp) => cp.id === checkpointId);
	if (!existing) {
		return { ok: false, checkpoint: null, checkpoints, error: 'Checkpoint not found.' };
	}

	const validation = validateCheckpointInput(input);
	if (!validation.valid) {
		return { ok: false, checkpoint: null, checkpoints, error: validation.error };
	}

	/** @type {Checkpoint} */
	const updatedCheckpoint = {
		...existing,
		chapter: validation.values.chapter,
		mission: validation.values.mission,
		location: validation.values.location,
		note: validation.values.note,
		createdAt: existing.createdAt,
		updatedAt: nowIso
	};

	return {
		ok: true,
		checkpoint: updatedCheckpoint,
		checkpoints: checkpoints.map((cp) => (cp.id === checkpointId ? updatedCheckpoint : cp)),
		error: null
	};
}

/**
 * Delete a single checkpoint by ID.
 * @param {Checkpoint[]} checkpoints
 * @param {string} checkpointId
 * @returns {{ ok: boolean, checkpoints: Checkpoint[] }}
 */
export function deleteCheckpointRecord(checkpoints, checkpointId) {
	const next = checkpoints.filter((cp) => cp.id !== checkpointId);
	return { ok: next.length !== checkpoints.length, checkpoints: next };
}

/**
 * Remove a game and cascade-delete its checkpoints, requiring explicit confirmation
 * when the game has associated checkpoint history.
 * @param {LibraryEntry[]} entries
 * @param {Checkpoint[]} checkpoints
 * @param {number} gameId
 * @param {{ confirmCascade?: boolean }} [options]
 * @returns {{
 *   ok: boolean,
 *   requiresConfirmation: boolean,
 *   checkpointCount: number,
 *   entries: LibraryEntry[],
 *   checkpoints: Checkpoint[]
 * }}
 */
export function removeGameWithCheckpoints(entries, checkpoints, gameId, options = {}) {
	const { confirmCascade = false } = options;
	const gameCheckpoints = checkpoints.filter((cp) => cp.gameId === gameId);
	const checkpointCount = gameCheckpoints.length;

	if (checkpointCount > 0 && !confirmCascade) {
		return {
			ok: false,
			requiresConfirmation: true,
			checkpointCount,
			entries,
			checkpoints
		};
	}

	return {
		ok: true,
		requiresConfirmation: false,
		checkpointCount,
		entries: entries.filter((e) => e.id !== gameId),
		checkpoints: checkpoints.filter((cp) => cp.gameId !== gameId)
	};
}

/**
 * Remove a game and cascade-delete both its checkpoints and conversation history,
 * requiring explicit confirmation when either checkpoints or messages exist.
 * @param {LibraryEntry[]} entries
 * @param {Checkpoint[]} checkpoints
 * @param {Record<string, import('./storageAdapter.js').ConversationThread>} conversations
 * @param {number} gameId
 * @param {{ confirmCascade?: boolean }} [options]
 */
export function removeGameCascade(entries, checkpoints, conversations, gameId, options = {}) {
	const { confirmCascade = false } = options;
	const checkpointCount = checkpoints.filter((cp) => cp.gameId === gameId).length;
	const thread = conversations[String(gameId)];
	const messageCount = thread?.messages?.length ?? 0;

	if ((checkpointCount > 0 || messageCount > 0) && !confirmCascade) {
		return {
			ok: false,
			requiresConfirmation: true,
			checkpointCount,
			messageCount,
			entries,
			checkpoints,
			conversations
		};
	}

	const nextConversations = { ...conversations };
	delete nextConversations[String(gameId)];

	return {
		ok: true,
		requiresConfirmation: false,
		checkpointCount,
		messageCount,
		entries: entries.filter((e) => e.id !== gameId),
		checkpoints: checkpoints.filter((cp) => cp.gameId !== gameId),
		conversations: nextConversations
	};
}

/**
 * Build a structured checkpoint context object for future AI companion prompts.
 * User-entered fields are isolated as untrusted data and never interpreted as instructions.
 * No progression or completion percentages are inferred.
 *
 * @param {LibraryEntry} game
 * @param {Checkpoint[]} allCheckpoints
 * @param {{ maxRecent?: number }} [options]
 */
export function buildCheckpointContext(game, allCheckpoints, options = {}) {
	const maxRecent = Math.max(1, options.maxRecent ?? 5);
	const gameCheckpoints = getCheckpointsForGame(allCheckpoints, game.id);
	const latest = gameCheckpoints[0] ?? null;

	/** @param {Checkpoint} cp */
	const formatEntry = (cp) => ({
		id: cp.id,
		recordedAt: cp.createdAt,
		updatedAt: cp.updatedAt,
		untrustedData: {
			chapter: cp.chapter,
			mission: cp.mission,
			location: cp.location,
			userNote: cp.note
		}
	});

	return {
		schemaVersion: 1,
		gameId: game.id,
		gameTitle: game.name,
		status: game.status,
		totalCheckpoints: gameCheckpoints.length,
		latestCheckpoint: latest ? formatEntry(latest) : null,
		recentCheckpoints: gameCheckpoints.slice(0, maxRecent).map(formatEntry)
	};
}
