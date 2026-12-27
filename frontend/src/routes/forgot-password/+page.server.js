import { fail } from '@sveltejs/kit';

export const actions = {
	/** @param {any} event */
	default: async ({ request, locals, url }) => {
		const supabase = locals.supabase;
		if (!supabase) {
			return fail(503, { error: 'Authentication is not configured in this environment.' });
		}

		const formData = await request.formData();
		const email = String(formData.get('email') ?? '').trim();

		if (!email || !email.includes('@')) {
			return fail(400, { email, error: 'Enter a valid email address.' });
		}

		const redirectTo = `${url.origin}/auth/callback?next=/reset-password`;
		await supabase.auth.resetPasswordForEmail(email, { redirectTo });

		// Privacy-safe response: never disclose whether an account exists
		return {
			submitted: true,
			email
		};
	}
};
