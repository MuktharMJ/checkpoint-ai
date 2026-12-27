import { createServerClient } from '@supabase/ssr';
import { resolveSupabasePublicConfig } from './config.js';

/**
 * Create a request-scoped SvelteKit server Supabase client backed by HTTP cookies.
 * Returns null when public Supabase env variables are not configured.
 *
 * @param {any} event
 */
export function createSupabaseServerClient(event) {
	const nodeEnv = /** @type {any} */ (globalThis).process?.env ?? {};
	const envSource = {
		...nodeEnv,
		...(import.meta.env ?? {})
	};
	const config = resolveSupabasePublicConfig(
		/** @type {Record<string, string | undefined>} */ (envSource)
	);
	if (!config.configured) return null;

	return createServerClient(config.url, config.publishableKey, {
		global: {
			fetch: event.fetch
		},
		cookies: {
			getAll() {
				return event.cookies.getAll();
			},
			setAll(cookiesToSet) {
				for (const { name, value, options } of cookiesToSet) {
					event.cookies.set(name, value, {
						...options,
						path: '/'
					});
				}
			}
		},
		auth: {
			flowType: 'pkce'
		}
	});
}
