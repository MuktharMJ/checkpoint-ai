import { redirect } from '@sveltejs/kit';
import { sanitizeRedirectPath } from '#lib/auth/redirects.js';
import { toSafeUserSummary } from '#lib/supabase/config.js';

/**
 * Server-side route guard for all protected application routes (`/dashboard`,
 * `/library`, `/discover`, `/companion`). Verifies the user via `getUser()` and
 * loads profile metadata with graceful fallback.
 *
 * @param {any} event
 */
export async function load({ locals, url }) {
	const { user } = await locals.safeGetSession();

	if (!user) {
		const redirectTo = sanitizeRedirectPath(`${url.pathname}${url.search}`, {
			origin: url.origin,
			fallback: '/dashboard'
		});
		throw redirect(303, `/login?redirectTo=${encodeURIComponent(redirectTo)}`);
	}

	const safeUser = toSafeUserSummary(user);
	let displayName = safeUser?.user_metadata.full_name ?? null;
	let avatarUrl = safeUser?.user_metadata.avatar_url ?? null;

	if (locals.supabase) {
		try {
			const { data: profileRow } = await locals.supabase
				.from('profiles')
				.select('display_name, avatar_url')
				.eq('id', user.id)
				.maybeSingle();

			if (profileRow) {
				if (typeof profileRow.display_name === 'string' && profileRow.display_name.trim()) {
					displayName = profileRow.display_name.trim();
				}
				if (typeof profileRow.avatar_url === 'string' && profileRow.avatar_url.trim()) {
					avatarUrl = profileRow.avatar_url.trim();
				}
			}
		} catch {
			// Fall back gracefully to verified auth user_metadata if profile query fails
		}
	}

	return {
		user: safeUser,
		profile: {
			displayName,
			avatarUrl
		}
	};
}
