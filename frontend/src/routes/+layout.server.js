import { toSafeUserSummary } from '#lib/supabase/config.js';

/** @type {import('./$types').LayoutServerLoad} */
export async function load({ locals }) {
	const { user } = await locals.safeGetSession();

	// Never serialize raw session tokens or unrelated cookies into PageData
	return {
		user: toSafeUserSummary(user)
	};
}
