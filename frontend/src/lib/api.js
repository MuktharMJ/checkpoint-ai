const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/**
 * Resolve the configured backend base URL for browser and SSR requests.
 * @returns {string}
 */
export function getApiBaseUrl() {
	const configured = import.meta.env.VITE_API_BASE_URL?.trim();
	return (configured || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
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
