import { verifyServerUser } from '#lib/supabase/config.js';
import { createSupabaseServerClient } from '#lib/supabase/server.js';

/**
 * @param {{
 *   event: any,
 *   resolve: (event: any, opts?: { filterSerializedResponseHeaders?: (name: string) => boolean }) => Promise<Response>
 * }} input
 */
export async function handle({ event, resolve }) {
	event.locals.supabase = createSupabaseServerClient(event);

	/**
	 * Always verify auth state via `supabase.auth.getUser()` rather than trusting
	 * unverified cookie session payloads.
	 */
	event.locals.safeGetSession = () => verifyServerUser(event.locals.supabase);

	return resolve(event, {
		filterSerializedResponseHeaders(name) {
			return name === 'content-range' || name === 'x-supabase-api-version';
		}
	});
}
