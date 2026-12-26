const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/**
 * Resolve the configured backend base URL for browser and SSR requests.
 * @returns {string}
 */
export function getApiBaseUrl() {
	const configured = import.meta.env?.VITE_API_BASE_URL?.trim();
	return (configured || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

/**
 * Extract a readable error message from a failed API response.
 * @param {Response} response
 * @param {string} fallback
 * @returns {Promise<string>}
 */
async function readErrorMessage(response, fallback) {
	try {
		const payload = await response.json();
		if (payload && typeof payload.detail === 'string') {
			return payload.detail;
		}
	} catch {
		// Ignore non-JSON error bodies
	}
	return `${fallback} (HTTP ${response.status})`;
}

/**
 * Fetch the backend health endpoint.
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<{ status: string, service: string, environment: string }>}
 */
export async function fetchHealth(fetchFn = fetch) {
	const response = await fetchFn(`${getApiBaseUrl()}/health`);

	if (!response.ok) {
		throw new Error(`Health check failed with status ${response.status}`);
	}

	return response.json();
}

/**
 * @typedef {Object} PlatformInfo
 * @property {string} name
 * @property {string | null} abbreviation
 */

/**
 * @typedef {Object} GameSummary
 * @property {number} id
 * @property {string} name
 * @property {string | null} slug
 * @property {string | null} release_date
 * @property {number | null} release_year
 * @property {string[]} genres
 * @property {PlatformInfo[]} platforms
 * @property {string | null} cover_url
 * @property {string | null} cover_url_2x
 * @property {string | null} igdb_url
 */

/**
 * @typedef {GameSummary & { summary: string | null }} GameDetail
 */

/**
 * @typedef {Object} GameSearchResponse
 * @property {string} query
 * @property {number} limit
 * @property {number} offset
 * @property {boolean} has_more
 * @property {GameSummary[]} items
 */

/**
 * Search IGDB games via the FastAPI backend.
 * @param {string} query
 * @param {{ limit?: number, offset?: number, signal?: AbortSignal, fetchFn?: typeof fetch }} [options]
 * @returns {Promise<GameSearchResponse>}
 */
export async function searchGames(query, options = {}) {
	const { limit = 20, offset = 0, signal, fetchFn = fetch } = options;
	const params = new URLSearchParams({
		q: query,
		limit: String(limit),
		offset: String(offset)
	});

	const response = await fetchFn(`${getApiBaseUrl()}/api/games/search?${params.toString()}`, {
		signal
	});

	if (!response.ok) {
		throw new Error(await readErrorMessage(response, 'Game search failed'));
	}

	return response.json();
}

/**
 * Fetch spoiler-safe game details by IGDB ID.
 * @param {number} igdbId
 * @param {{ signal?: AbortSignal, fetchFn?: typeof fetch }} [options]
 * @returns {Promise<GameDetail>}
 */
export async function fetchGameDetails(igdbId, options = {}) {
	const { signal, fetchFn = fetch } = options;
	const response = await fetchFn(`${getApiBaseUrl()}/api/games/${igdbId}`, { signal });

	if (!response.ok) {
		throw new Error(await readErrorMessage(response, 'Failed to load game details'));
	}

	return response.json();
}
