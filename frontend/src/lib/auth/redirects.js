/**
 * Strict internal redirect sanitization and auth error/profile helpers.
 * Prevents open redirects via protocol-relative URLs, encoded slashes/backslashes,
 * control characters, external origins, and auth redirect loops.
 */

const AUTH_LOOP_PATHS = ['/login', '/register', '/forgot-password', '/auth/callback', '/logout'];

/**
 * Validate and sanitize a post-auth redirect path against an expected origin.
 *
 * @param {string | null | undefined} rawPath
 * @param {{ origin?: string, fallback?: string, allowResetPassword?: boolean }} [options]
 * @returns {string}
 */
export function sanitizeRedirectPath(rawPath, options = {}) {
	const origin = options.origin ?? 'http://localhost:5173';
	const fallback = options.fallback ?? '/dashboard';
	const allowResetPassword = options.allowResetPassword ?? false;

	if (typeof rawPath !== 'string') return fallback;
	const trimmed = rawPath.trim();
	if (!trimmed) return fallback;

	// Reject ASCII control characters (including CR, LF, TAB, NUL) and backslashes
	if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return fallback;

	// Reject encoded slashes, backslashes, or control characters before URL parsing
	if (/%(2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(trimmed)) return fallback;

	// Must start with a single forward slash (reject //evil.com or http://...)
	if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;

	let resolved;
	try {
		resolved = new URL(trimmed, origin);
	} catch {
		return fallback;
	}

	if (resolved.origin !== origin) return fallback;

	const pathname = resolved.pathname;
	if (!pathname.startsWith('/') || pathname.startsWith('//')) return fallback;

	if (
		AUTH_LOOP_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
		(!allowResetPassword &&
			(pathname === '/reset-password' || pathname.startsWith('/reset-password/')))
	) {
		return fallback;
	}

	return `${pathname}${resolved.search}${resolved.hash}`;
}

/**
 * Map callback or auth error codes to safe user-facing messages without leaking internals.
 *
 * @param {string | null | undefined} code
 * @returns {string | null}
 */
export function mapAuthErrorCode(code) {
	switch (code) {
		case 'oauth_failed':
			return 'Google sign-in could not be completed. Please try again.';
		case 'invalid_callback':
			return 'The authentication link is missing, invalid, or has expired.';
		case 'recovery_required':
			return 'Open the password reset link from your email to set a new password.';
		case 'auth_unavailable':
			return 'Authentication is not configured in this environment.';
		default:
			return null;
	}
}

/**
 * Derive safe display name and initials from profile + verified user metadata.
 *
 * @param {{
 *   email?: string | null,
 *   displayName?: string | null,
 *   avatarUrl?: string | null,
 *   fullName?: string | null
 * } | null | undefined} source
 */
export function formatAccountDisplay(source) {
	const name =
		(typeof source?.displayName === 'string' && source.displayName.trim()) ||
		(typeof source?.fullName === 'string' && source.fullName.trim()) ||
		(typeof source?.email === 'string' && source.email.split('@')[0]) ||
		'Player';

	const email = typeof source?.email === 'string' ? source.email : null;
	const avatarUrl =
		typeof source?.avatarUrl === 'string' && /^https?:\/\//i.test(source.avatarUrl.trim())
			? source.avatarUrl.trim()
			: null;

	const words = name.split(/\s+/).filter(Boolean);
	const initials =
		words.length >= 2
			? `${words[0][0]}${words[1][0]}`.toUpperCase()
			: name.slice(0, 2).toUpperCase();

	return { name, email, avatarUrl, initials };
}
