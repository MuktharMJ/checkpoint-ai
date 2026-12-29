import { authorizedFetch, getApiBaseUrl } from '#lib/api.js';

/**
 * @typedef {Object} SseEvent
 * @property {string} event
 * @property {Record<string, any>} data
 */

/**
 * Parse incremental SSE text chunks, safely handling fragmented lines across reads.
 * @param {string} buffer
 * @param {string} chunk
 * @returns {{ events: SseEvent[], remainder: string }}
 */
export function parseSseChunk(buffer, chunk) {
	const combined = (buffer + chunk).replace(/\r\n/g, '\n');
	const blocks = combined.split('\n\n');
	const remainder = blocks.pop() ?? '';

	/** @type {SseEvent[]} */
	const events = [];
	for (const block of blocks) {
		if (!block.trim()) continue;

		let eventName = 'message';
		/** @type {string[]} */
		const dataLines = [];

		for (const line of block.split('\n')) {
			if (line.startsWith('event:')) {
				eventName = line.slice(6).trim();
			} else if (line.startsWith('data:')) {
				dataLines.push(line.slice(5).trim());
			}
		}

		if (dataLines.length === 0) continue;
		const rawJson = dataLines.join('\n');
		try {
			const parsed = JSON.parse(rawJson);
			if (parsed && typeof parsed === 'object') {
				events.push({ event: eventName, data: parsed });
			}
		} catch {
			// Ignore malformed SSE JSON payload
		}
	}

	return { events, remainder };
}

/**
 * Fetch non-secret companion status from the backend.
 * @param {typeof fetch} [fetchFn]
 */
export async function fetchCompanionStatus(fetchFn = fetch) {
	const response = await authorizedFetch(`${getApiBaseUrl()}/api/companion/status`, {}, fetchFn);
	if (!response.ok) {
		throw new Error(`Companion status failed (HTTP ${response.status})`);
	}
	return response.json();
}

/**
 * Send a companion chat request supporting both buffered JSON and SSE streams.
 * Never retries silently or switches models.
 *
 * @param {Record<string, any>} payload
 * @param {{
 *   signal?: AbortSignal,
 *   fetchFn?: typeof fetch,
 *   onDelta?: (text: string, meta?: { spoilerFlagged?: boolean }) => void,
 *   onUsage?: (usage: Record<string, any>) => void,
 *   onDone?: (meta: Record<string, any>) => void,
 *   onError?: (detail: string, code?: string) => void
 * }} [options]
 */
export async function sendCompanionChat(payload, options = {}) {
	const { signal, fetchFn = fetch, onDelta, onUsage, onDone, onError } = options;

	const response = await authorizedFetch(
		`${getApiBaseUrl()}/api/companion/chat`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload),
			signal
		},
		fetchFn
	);

	if (!response.ok) {
		let detail = `Companion request failed (HTTP ${response.status})`;
		try {
			const errBody = await response.json();
			if (errBody && typeof errBody.detail === 'string') {
				detail = errBody.detail;
			}
		} catch {
			// Ignore non-JSON error body
		}
		throw new Error(detail);
	}

	const contentType = response.headers.get('content-type') || '';
	if (!contentType.includes('text/event-stream')) {
		const data = await response.json();
		const text = typeof data.content === 'string' ? data.content : '';
		if (!text.trim()) {
			throw new Error('The companion returned an empty response.');
		}
		onDelta?.(text, { spoilerFlagged: Boolean(data.spoiler_check_flagged) });
		if (data.usage) onUsage?.(data.usage);
		const citations = Array.isArray(data.citations) ? data.citations : [];
		const groundingStatus =
			typeof data.grounding_status === 'string' ? data.grounding_status : null;
		const groundingNote = typeof data.grounding_note === 'string' ? data.grounding_note : null;
		onDone?.({
			model: data.model ?? null,
			buffered: Boolean(data.buffered),
			grounding_status: groundingStatus,
			grounding_note: groundingNote,
			citations
		});
		return {
			content: text,
			model: data.model ?? null,
			spoilerFlagged: Boolean(data.spoiler_check_flagged),
			groundingStatus,
			groundingNote,
			citations,
			usage: data.usage ?? null,
			incomplete: false
		};
	}

	if (!response.body) {
		throw new Error('Streaming response body was unavailable.');
	}

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let fullContent = '';
	let finalModel = /** @type {string | null} */ (null);
	let spoilerFlagged = false;
	let finalGroundingStatus = /** @type {string | null} */ (null);
	let finalGroundingNote = /** @type {string | null} */ (null);
	let finalCitations = /** @type {Array<Record<string, any>>} */ ([]);
	let finalUsage = /** @type {Record<string, any> | null} */ (null);
	let receivedDone = false;
	let streamErrorDetail = /** @type {string | null} */ (null);

	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;

			const chunk = decoder.decode(value, { stream: true });
			const parsed = parseSseChunk(buffer, chunk);
			buffer = parsed.remainder;

			for (const evt of parsed.events) {
				if (evt.event === 'delta' && typeof evt.data.content === 'string') {
					fullContent += evt.data.content;
					if (evt.data.spoiler_check_flagged) {
						spoilerFlagged = true;
					}
					onDelta?.(evt.data.content, { spoilerFlagged });
				} else if (evt.event === 'usage') {
					finalUsage = evt.data;
					onUsage?.(evt.data);
				} else if (evt.event === 'done') {
					receivedDone = true;
					if (typeof evt.data.model === 'string') {
						finalModel = evt.data.model;
					}
					if (typeof evt.data.grounding_status === 'string') {
						finalGroundingStatus = evt.data.grounding_status;
					}
					if (typeof evt.data.grounding_note === 'string') {
						finalGroundingNote = evt.data.grounding_note;
					}
					if (Array.isArray(evt.data.citations)) {
						finalCitations = evt.data.citations;
					}
					onDone?.(evt.data);
				} else if (evt.event === 'error') {
					streamErrorDetail =
						typeof evt.data.detail === 'string'
							? evt.data.detail
							: 'Stream interrupted by provider error.';
					onError?.(streamErrorDetail, evt.data.code);
				}
			}
		}

		// Flush any trailing complete block without double-newline
		if (buffer.trim()) {
			const flushed = parseSseChunk(buffer + '\n\n', '');
			for (const evt of flushed.events) {
				if (evt.event === 'delta' && typeof evt.data.content === 'string') {
					fullContent += evt.data.content;
					onDelta?.(evt.data.content, { spoilerFlagged });
				} else if (evt.event === 'done') {
					receivedDone = true;
					if (typeof evt.data.model === 'string') finalModel = evt.data.model;
					if (typeof evt.data.grounding_status === 'string') {
						finalGroundingStatus = evt.data.grounding_status;
					}
					if (typeof evt.data.grounding_note === 'string') {
						finalGroundingNote = evt.data.grounding_note;
					}
					if (Array.isArray(evt.data.citations)) {
						finalCitations = evt.data.citations;
					}
					onDone?.(evt.data);
				} else if (evt.event === 'error') {
					streamErrorDetail =
						typeof evt.data.detail === 'string'
							? evt.data.detail
							: 'Stream interrupted by provider error.';
					onError?.(streamErrorDetail, evt.data.code);
				}
			}
		}
	} finally {
		reader.releaseLock();
	}

	if (streamErrorDetail) {
		return {
			content: fullContent,
			model: finalModel,
			spoilerFlagged,
			groundingStatus: finalGroundingStatus,
			groundingNote: finalGroundingNote,
			citations: finalCitations,
			usage: finalUsage,
			incomplete: true,
			error: streamErrorDetail
		};
	}

	if (!fullContent.trim()) {
		throw new Error('The companion returned an empty response.');
	}

	return {
		content: fullContent,
		model: finalModel,
		spoilerFlagged,
		groundingStatus: finalGroundingStatus,
		groundingNote: finalGroundingNote,
		citations: finalCitations,
		usage: finalUsage,
		incomplete: !receivedDone
	};
}
