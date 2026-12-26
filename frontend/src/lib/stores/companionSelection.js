/**
 * Pure game-selection helper for `/companion?gameId=ID`.
 * Handles valid IDs, invalid/missing IDs, and automatic fallback to the most
 * recently updated Playing game.
 */

/**
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 */

/**
 * @param {LibraryEntry[]} entries
 * @param {LibraryEntry[]} continuePlaying
 * @param {string | null | undefined} requestedGameIdParam
 * @returns {{
 *   game: LibraryEntry | null,
 *   invalidRequestedId: boolean,
 *   requestedId: string | null
 * }}
 */
export function resolveCompanionGame(entries, continuePlaying, requestedGameIdParam) {
	const raw = typeof requestedGameIdParam === 'string' ? requestedGameIdParam.trim() : '';
	const fallback = continuePlaying[0] ?? entries[0] ?? null;

	if (!raw) {
		return {
			game: fallback,
			invalidRequestedId: false,
			requestedId: null
		};
	}

	if (!/^\d+$/.test(raw)) {
		return {
			game: fallback,
			invalidRequestedId: true,
			requestedId: raw
		};
	}

	const parsedId = Number(raw);
	const matched = entries.find((entry) => entry.id === parsedId) ?? null;

	if (!matched) {
		return {
			game: fallback,
			invalidRequestedId: true,
			requestedId: raw
		};
	}

	return {
		game: matched,
		invalidRequestedId: false,
		requestedId: raw
	};
}
