import { redirect } from '@sveltejs/kit';

const RECOVERY_COOKIE_NAME = 'cp_recovery_verified';

/**
 * CSRF-safe POST logout handler. Clears recovery context and Supabase session cookies.
 * @param {any} event
 */
export async function POST({ locals, cookies }) {
	cookies.delete(RECOVERY_COOKIE_NAME, { path: '/' });

	if (locals.supabase) {
		await locals.supabase.auth.signOut();
	}

	throw redirect(303, '/login');
}
