const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/** @type {() => Promise<string | null>} */
let getAccessTokenFn = async () => null;
/** @type {() => Promise<string | null>} */
let refreshAccessTokenFn = async () => null;

/**
 * Configure the active auth token provider (called by AppShell with the browser Supabase client).
 * @param {{
 *   getAccessToken: () => Promise<string | null>,
 *   refreshAccessToken?: () => Promise<string | null>
 * }} provider
 */
export function setAuthTokenProvider(provider) {
	getAccessTokenFn = provider.getAccessToken;
	refreshAccessTokenFn = provider.refreshAccessToken ?? (async () => null);
}

/**
 * Perform a backend request with Bearer auth and at most ONE token-refresh retry on 401.
 * Never logs raw tokens or retries infinitely.
 * @param {string} url
 * @param {RequestInit} [init]
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<Response>}
 */
export async function authorizedFetch(url, init = {}, fetchFn = fetch) {
	const token = await getAccessTokenFn();
	const headers = new Headers(init.headers ?? {});
	if (token && !headers.has('Authorization')) {
		headers.set('Authorization', `Bearer ${token}`);
	}

	const firstResponse = await fetchFn(url, { ...init, headers });
	if (firstResponse.status !== 401 || init.signal?.aborted) {
		return firstResponse;
	}

	const refreshedToken = await refreshAccessTokenFn();
	if (!refreshedToken || refreshedToken === token || init.signal?.aborted) {
		return firstResponse;
	}

	const retryHeaders = new Headers(init.headers ?? {});
	retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
	return fetchFn(url, { ...init, headers: retryHeaders });
}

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
 * @property {string | null} [artwork_url]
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

	const response = await authorizedFetch(
		`${getApiBaseUrl()}/api/games/search?${params.toString()}`,
		{ signal },
		fetchFn
	);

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
	const response = await authorizedFetch(
		`${getApiBaseUrl()}/api/games/${igdbId}`,
		{ signal },
		fetchFn
	);

	if (!response.ok) {
		throw new Error(await readErrorMessage(response, 'Failed to load game details'));
	}

	return response.json();
}

/**
 * Trigger trusted backend IGDB-to-Supabase catalog upsert for an IGDB game ID.
 * Sends only the validated numeric ID; the backend fetches canonical metadata from IGDB.
 * @param {number} igdbId
 * @param {{ signal?: AbortSignal, fetchFn?: typeof fetch }} [options]
 * @returns {Promise<GameDetail>}
 */
export async function syncGameCatalog(igdbId, options = {}) {
	const { signal, fetchFn = fetch } = options;
	const response = await authorizedFetch(
		`${getApiBaseUrl()}/api/games/${igdbId}/catalog`,
		{ method: 'POST', signal },
		fetchFn
	);

	if (!response.ok) {
		throw new Error(await readErrorMessage(response, 'Failed to sync shared game catalog'));
	}

	return response.json();
}

/**
 * Fetch curated canonical IGDB covers and landscape promotional art for public showcase.
 * Fails gracefully (returns empty array) when backend or IGDB credentials are offline.
 * @param {{ signal?: AbortSignal, fetchFn?: typeof fetch }} [options]
 * @returns {Promise<GameSummary[]>}
 */
export async function fetchShowcaseGames(options = {}) {
	const { signal, fetchFn = fetch } = options;
	try {
		const response = await fetchFn(`${getApiBaseUrl()}/api/games/showcase`, { signal });
		if (!response.ok) return [];
		const data = await response.json();
		return Array.isArray(data) ? data : [];
	} catch {
		return [];
	}
}
