import { fail, redirect } from '@sveltejs/kit';

/** @param {any} event */
export async function load({ locals }) {
	const { user } = await locals.safeGetSession();
	if (user) {
		throw redirect(303, '/dashboard');
	}
	return {};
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
		const confirmPassword = String(formData.get('confirmPassword') ?? '');

		if (!email || !password) {
			return fail(400, { email, error: 'Email and password are required.' });
		}
		if (password.length < 8) {
			return fail(400, { email, error: 'Password must be at least 8 characters long.' });
		}
		if (password !== confirmPassword) {
			return fail(400, { email, error: 'Passwords do not match.' });
		}

		const emailRedirectTo = new URL('/auth/callback', url.origin).toString();
		const { data, error } = await supabase.auth.signUp({
			email,
			password,
			options: { emailRedirectTo }
		});

		if (error) {
			return fail(400, {
				email,
				error: 'Unable to create account. Check your email or try signing in instead.'
			});
		}

		if (data.session) {
			throw redirect(303, '/dashboard');
		}

		return {
			success: true,
			email
		};
	}
};
