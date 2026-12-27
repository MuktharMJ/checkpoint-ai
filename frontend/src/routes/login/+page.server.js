import { fail, redirect } from '@sveltejs/kit';
import { mapAuthErrorCode, sanitizeRedirectPath } from '#lib/auth/redirects.js';

/** @param {any} event */
export async function load({ locals, url }) {
	const redirectTo = sanitizeRedirectPath(url.searchParams.get('redirectTo'), {
		origin: url.origin,
		fallback: '/dashboard'
	});

	const { user } = await locals.safeGetSession();
	if (user) {
		throw redirect(303, redirectTo);
	}

	const callbackError = mapAuthErrorCode(url.searchParams.get('error'));

	return {
		redirectTo,
		callbackError
	};
}

export const actions = {
	/** @param {any} event */
	default: async ({ request, locals, url }) => {
		const supabase = locals.supabase;
		if (!supabase) {
			return fail(503, { error: 'Authentication is not configured in this environment.' });
		}

		const formData = await request.formData();
		const email = String(formData.get('email') ?? '').trim();
		const password = String(formData.get('password') ?? '');
		const redirectTo = sanitizeRedirectPath(String(formData.get('redirectTo') ?? ''), {
			origin: url.origin,
			fallback: '/dashboard'
		});

		if (!email || !password) {
			return fail(400, {
				email,
				error: 'Enter both your email address and password.'
			});
		}

		const { error } = await supabase.auth.signInWithPassword({ email, password });
		if (error) {
			return fail(401, {
				email,
				error: 'Invalid email or password.'
			});
		}

		throw redirect(303, redirectTo);
	}
};
