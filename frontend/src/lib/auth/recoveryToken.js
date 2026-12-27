export const RECOVERY_COOKIE_NAME = 'cp_recovery_verified';
const RECOVERY_TTL_MS = 10 * 60 * 1000; // 10 minutes

const encoder = new TextEncoder();

// Per-process ephemeral fallback secret for local development only when RECOVERY_COOKIE_SECRET is unset.
const EPHEMERAL_BYTES = new Uint8Array(32);
globalThis.crypto.getRandomValues(EPHEMERAL_BYTES);
const EPHEMERAL_SECRET = Array.from(EPHEMERAL_BYTES, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Resolve the server-side HMAC secret (never exposed to clients).
 * Fails closed in production if RECOVERY_COOKIE_SECRET is missing or weak (< 32 chars).
 * @param {string | undefined} [configuredSecret]
 * @returns {string | null}
 */
function getSecret(configuredSecret) {
	const nodeEnv = /** @type {any} */ (globalThis).process?.env ?? {};
	const envSecret = configuredSecret ?? nodeEnv.RECOVERY_COOKIE_SECRET;
	if (typeof envSecret === 'string' && envSecret.trim().length >= 32) {
		return envSecret.trim();
	}
	if (nodeEnv.NODE_ENV === 'production') {
		return null;
	}
	return EPHEMERAL_SECRET;
}

/**
 * @param {string} secret
 */
async function importHmacKey(secret) {
	return globalThis.crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function toHex(bytes) {
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @param {string} hex
 * @returns {Uint8Array<ArrayBuffer> | null}
 */
function fromHex(hex) {
	if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
	const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
	for (let i = 0; i < hex.length; i += 2) {
		out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
	}
	return out;
}

/**
 * Decode a verified JWT payload safely on the server.
 * @param {string | null | undefined} accessToken
 * @returns {Record<string, any> | null}
 */
function decodeJwtPayload(accessToken) {
	if (typeof accessToken !== 'string') return null;
	const parts = accessToken.split('.');
	if (parts.length !== 3) return null;
	try {
		const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
		const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
		const parsed = JSON.parse(atob(padded));
		return parsed && typeof parsed === 'object' ? parsed : null;
	} catch {
		return null;
	}
}

/**
 * Extract the `session_id` claim from a verified Supabase JWT.
 * @param {string | null | undefined} accessToken
 * @returns {string | null}
 */
export function extractSessionIdFromJwt(accessToken) {
	const payload = decodeJwtPayload(accessToken);
	const sid = payload?.session_id;
	return typeof sid === 'string' && sid.trim() ? sid.trim() : null;
}

/**
 * Inspect a verified Supabase JWT's `amr` claim for `method: "recovery"`.
 * Must only be called on a token already verified by Supabase Auth.
 * @param {string | null | undefined} accessToken
 * @returns {boolean}
 */
export function hasRecoveryAmrClaim(accessToken) {
	const payload = decodeJwtPayload(accessToken);
	if (!Array.isArray(payload?.amr)) return false;
	return payload.amr.some(
		(/** @type {any} */ entry) =>
			entry && typeof entry === 'object' && entry.method === 'recovery'
	);
}

/**
 * Sign a short-lived recovery verification token bound to both `userId` and `sessionId`.
 * @param {string} userId
 * @param {string} sessionId
 * @param {{ nowMs?: number, secret?: string }} [options]
 * @returns {Promise<string | null>}
 */
export async function createRecoveryToken(userId, sessionId, options = {}) {
	if (!userId || !sessionId) return null;
	const secret = getSecret(options.secret);
	if (!secret) return null;

	const nowMs = options.nowMs ?? Date.now();
	const expiresAt = nowMs + RECOVERY_TTL_MS;
	const payload = `${userId}.${sessionId}.${expiresAt}`;
	const key = await importHmacKey(secret);
	const sigBuffer = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payload));
	return `${payload}.${toHex(new Uint8Array(sigBuffer))}`;
}

/**
 * Verify a recovery token against the currently authenticated user ID, session ID, and expiry.
 * Uses Web Crypto `subtle.verify` for constant-time HMAC verification.
 * @param {string | null | undefined} token
 * @param {string | null | undefined} expectedUserId
 * @param {string | null | undefined} expectedSessionId
 * @param {{ nowMs?: number, secret?: string }} [options]
 * @returns {Promise<boolean>}
 */
export async function verifyRecoveryToken(
	token,
	expectedUserId,
	expectedSessionId,
	options = {}
) {
	if (
		typeof token !== 'string' ||
		typeof expectedUserId !== 'string' ||
		!expectedUserId ||
		typeof expectedSessionId !== 'string' ||
		!expectedSessionId
	) {
		return false;
	}

	const secret = getSecret(options.secret);
	if (!secret) return false;

	const parts = token.split('.');
	if (parts.length !== 4) return false;

	const [tokenUserId, tokenSessionId, expiresRaw, providedHex] = parts;
	if (tokenUserId !== expectedUserId || tokenSessionId !== expectedSessionId) return false;

	const expiresAt = Number(expiresRaw);
	const nowMs = options.nowMs ?? Date.now();
	if (!Number.isFinite(expiresAt) || nowMs >= expiresAt) return false;

	const providedBytes = fromHex(providedHex);
	if (!providedBytes) return false;

	const key = await importHmacKey(secret);
	return globalThis.crypto.subtle.verify(
		'HMAC',
		key,
		providedBytes,
		encoder.encode(`${tokenUserId}.${tokenSessionId}.${expiresRaw}`)
	);
}
