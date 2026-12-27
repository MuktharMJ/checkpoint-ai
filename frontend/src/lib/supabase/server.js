import { createServerClient } from '@supabase/ssr';
import { env } from '$env/dynamic/public';
import { resolveSupabasePublicConfig } from './config.js';

/**
 * Create a request-scoped SvelteKit server Supabase client backed by HTTP cookies.
 * Returns null when public Supabase env variables are not configured.
 *
 * @param {import('@sveltejs/kit').RequestEvent} event
 */
export function createSupabaseServerClient(event) {
	const config = resolveSupabasePublicConfig(env);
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
