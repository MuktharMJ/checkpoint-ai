/**
 * Pure Supabase public configuration validator.
 * Reads only public URL and publishable key; never touches service_role secrets.
 */

/**
 * @param {Record<string, string | undefined>} envSource
 * @returns {{ url: string, publishableKey: string, configured: boolean }}
 */
export function resolveSupabasePublicConfig(envSource = {}) {
	const rawUrl = typeof envSource.PUBLIC_SUPABASE_URL === 'string' ? envSource.PUBLIC_SUPABASE_URL.trim() : '';
	const rawKey =
		typeof envSource.PUBLIC_SUPABASE_PUBLISHABLE_KEY === 'string'
			? envSource.PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim()
			: '';

	let validUrl = '';
	if (rawUrl) {
		try {
			const parsed = new URL(rawUrl);
			if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
				validUrl = parsed.origin;
			}
		} catch {
			validUrl = '';
		}
	}

	const configured = Boolean(validUrl && rawKey);
	return {
		url: validUrl,
		publishableKey: rawKey,
		configured
	};
}

/**
 * Verify the authenticated user via Supabase Auth server (`getUser()`) rather
 * than trusting unverified cookie session payloads (`getSession()`).
 *
 * @param {import('@supabase/supabase-js').SupabaseClient | null} supabase
 * @returns {Promise<{ user: import('@supabase/supabase-js').User | null }>}
 */
export async function verifyServerUser(supabase) {
	if (!supabase) {
		return { user: null };
	}
	try {
		const { data, error } = await supabase.auth.getUser();
		if (error || !data?.user) {
			return { user: null };
		}
		return { user: data.user };
	} catch {
		return { user: null };
	}
}

/**
 * Project a verified Supabase User into a minimal, token-free summary safe for
 * serialized PageData.
 *
 * @param {import('@supabase/supabase-js').User | null} user
 */
export function toSafeUserSummary(user) {
	if (!user) return null;
	return {
		id: user.id,
		email: user.email ?? null,
		user_metadata: {
			full_name:
				typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : null,
			avatar_url:
				typeof user.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : null
		}
	};
}
