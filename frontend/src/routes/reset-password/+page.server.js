import { fail, redirect } from '@sveltejs/kit';
import {
	extractSessionIdFromJwt,
	RECOVERY_COOKIE_NAME,
	verifyRecoveryToken
} from '#lib/auth/recoveryToken.js';

/**
 * Verify both the Supabase user (`getUser()`) and that the recovery cookie is
 * bound to both `user.id` and the active session's `session_id`.
 * @param {any} locals
 * @param {any} cookies
 */
async function hasVerifiedRecoveryContext(locals, cookies) {
	const { user } = await locals.safeGetSession();
	if (!user || !locals.supabase) return { ok: false, user: null };

	const {
		data: { session }
	} = await locals.supabase.auth.getSession();
	const sessionId = extractSessionIdFromJwt(session?.access_token);
	const token = cookies.get(RECOVERY_COOKIE_NAME);

	const valid = await verifyRecoveryToken(token, user.id, sessionId);
	return { ok: valid, user: valid ? user : null };
}

/** @param {any} event */
export async function load({ locals, cookies }) {
	const check = await hasVerifiedRecoveryContext(locals, cookies);
	if (!check.ok) {
		throw redirect(303, '/login?error=recovery_required');
	}
	return {};
}

export const actions = {
	/** @param {any} event */
	default: async ({ request, locals, cookies }) => {
		const supabase = locals.supabase;
		if (!supabase) {
			return fail(503, { error: 'Authentication is not configured in this environment.' });
		}

		const check = await hasVerifiedRecoveryContext(locals, cookies);
		if (!check.ok) {
			throw redirect(303, '/login?error=recovery_required');
		}

		const formData = await request.formData();
		const password = String(formData.get('password') ?? '');
		const confirmPassword = String(formData.get('confirmPassword') ?? '');

		if (password.length < 8) {
			return fail(400, { error: 'New password must be at least 8 characters long.' });
		}
		if (password !== confirmPassword) {
			return fail(400, { error: 'Passwords do not match.' });
		}

		const { error } = await supabase.auth.updateUser({ password });
		if (error) {
			return fail(400, {
				error: 'Unable to update password. Please request a fresh recovery link.'
			});
		}

		cookies.delete(RECOVERY_COOKIE_NAME, { path: '/' });
		throw redirect(303, '/dashboard');
	}
};
