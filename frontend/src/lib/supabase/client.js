import { createBrowserClient } from '@supabase/ssr';
import { resolveSupabasePublicConfig } from './config.js';

/**
 * Create a SvelteKit browser Supabase client configured for PKCE OAuth.
 * Returns null when public Supabase env variables are not configured.
 *
 * @param {typeof fetch} [customFetch]
 */
export function createSupabaseBrowserClient(customFetch) {
	const config = resolveSupabasePublicConfig(
		/** @type {Record<string, string | undefined>} */ (import.meta.env ?? {})
	);
	if (!config.configured) return null;

	return createBrowserClient(config.url, config.publishableKey, {
		global: customFetch ? { fetch: customFetch } : undefined,
		auth: {
			flowType: 'pkce',
			detectSessionInUrl: true
		}
	});
}
