import { redirect } from '@sveltejs/kit';
import { sanitizeRedirectPath } from '#lib/auth/redirects.js';
import {
	createRecoveryToken,
	extractSessionIdFromJwt,
	hasRecoveryAmrClaim,
	RECOVERY_COOKIE_NAME
} from '#lib/auth/recoveryToken.js';

const ALLOWED_OTP_TYPES = new Set(['signup', 'email', 'recovery', 'email_change']);

/**
 * Handle OAuth PKCE code exchange and email verification / password recovery callbacks.
 * Recovery authorization is derived strictly from verified OTP type (`recovery`) or
 * verified JWT `amr` claim—never from an arbitrary redirect query parameter.
 * Never logs authorization codes, tokens, or cookies.
 * @param {any} event
 */
export async function GET({ url, locals, cookies }) {
	const supabase = locals.supabase;
	if (!supabase) {
		throw redirect(303, '/login?error=auth_unavailable');
	}

	const providerError = url.searchParams.get('error');
	if (providerError) {
		throw redirect(303, '/login?error=oauth_failed');
	}

	const code = url.searchParams.get('code');
	const tokenHash = url.searchParams.get('token_hash');
	const otpType = url.searchParams.get('type');
	const rawNext = url.searchParams.get('next') ?? url.searchParams.get('redirectTo');

	let isVerifiedRecovery = false;
	/** @type {string | null} */
	let accessToken = null;

	if (code) {
		const { data, error } = await supabase.auth.exchangeCodeForSession(code);
		if (error) {
			throw redirect(303, '/login?error=invalid_callback');
		}
		accessToken = data?.session?.access_token ?? null;
		isVerifiedRecovery = hasRecoveryAmrClaim(accessToken);
	} else if (tokenHash && otpType && ALLOWED_OTP_TYPES.has(otpType)) {
		const { data, error } = await supabase.auth.verifyOtp({
			type: /** @type {'signup' | 'email' | 'recovery' | 'email_change'} */ (otpType),
			token_hash: tokenHash
		});
		if (error) {
			throw redirect(303, '/login?error=invalid_callback');
		}
		accessToken = data?.session?.access_token ?? null;
		isVerifiedRecovery = otpType === 'recovery';
	} else {
		throw redirect(303, '/login?error=invalid_callback');
	}

	// Independently verify the resulting user session via Supabase Auth server
	const { user } = await locals.safeGetSession();
	if (!user) {
		throw redirect(303, '/login?error=invalid_callback');
	}

	if (isVerifiedRecovery) {
		const sessionId = extractSessionIdFromJwt(accessToken);
		const recoveryToken = sessionId ? await createRecoveryToken(user.id, sessionId) : null;
		if (!recoveryToken) {
			throw redirect(303, '/login?error=recovery_required');
		}

		const isProd = /** @type {any} */ (globalThis).process?.env?.NODE_ENV === 'production';
		cookies.set(RECOVERY_COOKIE_NAME, recoveryToken, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: isProd || url.protocol === 'https:',
			maxAge: 600
		});
		throw redirect(303, '/reset-password');
	}

	const destination = sanitizeRedirectPath(rawNext, {
		origin: url.origin,
		fallback: '/dashboard'
	});
	throw redirect(303, destination);
}
