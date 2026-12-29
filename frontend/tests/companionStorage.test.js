import test from 'node:test';
import assert from 'node:assert/strict';

import {
	LIBRARY_SCHEMA_VERSION_V3,
	LIBRARY_STORAGE_KEY_V1,
	LIBRARY_STORAGE_KEY_V2,
	LIBRARY_STORAGE_KEY_V3,
	MAX_CONVERSATION_MESSAGES,
	loadLibraryState,
	saveLibraryState
} from '../src/lib/stores/storageAdapter.js';
import {
	createCheckpointRecord,
	removeGameCascade
} from '../src/lib/stores/checkpointContext.js';
import {
	BACKEND_CONTEXT_MESSAGE_LIMIT,
	appendMessageToThread,
	buildCompanionChatPayload,
	buildSuggestedPrompts,
	clearThreadWithConfirmation,
	createCheckpointSnapshot,
	getThreadForGame,
	prepareRetryMessages,
	setThreadPreferences
} from '../src/lib/stores/companionContext.js';
import { parseSseChunk, sendCompanionChat } from '../src/lib/companionApi.js';

function createMockStorage(initial = {}, options = {}) {
	const map = new Map(Object.entries(initial));
	return {
		getItem(key) {
			return map.has(key) ? map.get(key) : null;
		},
		setItem(key, value) {
			if (options.failWrites) {
				const err = new Error('QuotaExceededError: storage full');
				err.name = 'QuotaExceededError';
				throw err;
			}
			map.set(key, String(value));
		}
	};
}

const GAME_A = {
	id: 1942,
	name: 'Elden Ring',
	slug: 'elden-ring',
	cover_url: null,
	cover_url_2x: null,
	release_date: '2022-02-25',
	release_year: 2022,
	genres: ['Role-playing (RPG)'],
	platforms: [{ name: 'PC', abbreviation: 'PC' }],
	summary: null,
	igdb_url: null,
	status: 'playing',
	addedAt: '2026-12-24T10:00:00.000Z',
	updatedAt: '2026-12-24T10:00:00.000Z'
};

const GAME_B = {
	...GAME_A,
	id: 7331,
	name: "Uncharted 4: A Thief's End",
	slug: 'uncharted-4'
};

test('migrates v2 to v3 idempotently while preserving v1 and v2 backups', async () => {
	const v1Backup = JSON.stringify({ version: 1, items: [GAME_A] });
	const cp = createCheckpointRecord([], GAME_A.id, { location: 'Limgrave' }).checkpoint;
	const v2Payload = JSON.stringify({
		version: 2,
		items: [GAME_A],
		checkpoints: [cp]
	});

	const storage = createMockStorage({
		[LIBRARY_STORAGE_KEY_V1]: v1Backup,
		[LIBRARY_STORAGE_KEY_V2]: v2Payload
	});

	const first = await loadLibraryState(storage);
	assert.equal(first.migrated, true);
	assert.equal(first.corrupted, false);
	assert.equal(first.entries.length, 1);
	assert.equal(first.checkpoints.length, 1);
	assert.deepEqual(first.conversations, {});

	// Backups remain untouched
	assert.equal(storage.getItem(LIBRARY_STORAGE_KEY_V1), v1Backup);
	assert.equal(storage.getItem(LIBRARY_STORAGE_KEY_V2), v2Payload);

	const parsedV3 = JSON.parse(storage.getItem(LIBRARY_STORAGE_KEY_V3));
	assert.equal(parsedV3.version, LIBRARY_SCHEMA_VERSION_V3);
	assert.equal(parsedV3.checkpoints.length, 1);

	// Second load reads v3 directly
	const second = await loadLibraryState(storage);
	assert.equal(second.migrated, false);
	assert.equal(second.entries.length, 1);
	assert.equal(second.checkpoints.length, 1);
});

test('protects corrupted v3 storage and surfaces write failures', async () => {
	const corrupted = '{bad-v3-json';
	const storage = createMockStorage({ [LIBRARY_STORAGE_KEY_V3]: corrupted });
	const loaded = await loadLibraryState(storage);
	assert.equal(loaded.corrupted, true);
	assert.equal(storage.getItem(LIBRARY_STORAGE_KEY_V3), corrupted);

	const failStorage = createMockStorage({}, { failWrites: true });
	const writeRes = await saveLibraryState([GAME_A], [], {}, failStorage);
	assert.equal(writeRes.ok, false);
	assert.match(writeRes.error ?? '', /QuotaExceededError/);
});

test('isolates conversations across games and enforces history and payload limits', () => {
	let convs = {};
	for (let i = 0; i < MAX_CONVERSATION_MESSAGES + 5; i += 1) {
		convs = appendMessageToThread(convs, GAME_A.id, {
			role: i % 2 === 0 ? 'user' : 'assistant',
			content: `Message ${i}`
		}).conversations;
	}
	convs = appendMessageToThread(convs, GAME_B.id, {
		role: 'user',
		content: 'Madagascar puzzle help'
	}).conversations;

	convs = setThreadPreferences(convs, GAME_B.id, {
		spoilerMode: 'standard',
		hintLevel: 'direct'
	});

	const threadA = getThreadForGame(convs, GAME_A.id);
	const threadB = getThreadForGame(convs, GAME_B.id);
	assert.equal(threadA.messages.length, MAX_CONVERSATION_MESSAGES);
	assert.equal(threadA.messages[0].content, 'Message 5');
	assert.equal(threadB.messages.length, 1);
	assert.equal(threadB.spoilerMode, 'standard');
	assert.equal(threadA.spoilerMode, 'strict');

	const cpA = createCheckpointRecord([], GAME_A.id, { location: 'Limgrave' }).checkpoint;
	const cpB = createCheckpointRecord([cpA], GAME_B.id, { chapter: 'Chapter 10' }).checkpoints;

	const payloadA = buildCompanionChatPayload(GAME_A, cpB, threadA);
	assert.equal(payloadA.game.id, GAME_A.id);
	assert.equal(payloadA.messages.length, BACKEND_CONTEXT_MESSAGE_LIMIT);
	assert.equal(payloadA.latest_checkpoint?.untrustedData?.location ?? payloadA.latest_checkpoint?.location, 'Limgrave');
	assert.equal(payloadA.messages.some((m) => m.content.includes('Madagascar')), false);
});

test('cascade deletion requires confirmation when conversation messages exist', () => {
	const convs = appendMessageToThread({}, GAME_A.id, {
		role: 'user',
		content: 'Where is Margit?'
	}).conversations;

	const unconfirmed = removeGameCascade([GAME_A, GAME_B], [], convs, GAME_A.id);
	assert.equal(unconfirmed.ok, false);
	assert.equal(unconfirmed.requiresConfirmation, true);
	assert.equal(unconfirmed.messageCount, 1);

	const confirmed = removeGameCascade([GAME_A, GAME_B], [], convs, GAME_A.id, {
		confirmCascade: true
	});
	assert.equal(confirmed.ok, true);
	assert.equal(confirmed.entries.length, 1);
	assert.equal(confirmed.conversations[String(GAME_A.id)], undefined);
});

test('supports retry without duplicate user messages and confirmed clear', () => {
	let convs = appendMessageToThread({}, GAME_A.id, {
		role: 'user',
		content: 'Hint for Stormveil?'
	}).conversations;
	convs = appendMessageToThread(convs, GAME_A.id, {
		role: 'assistant',
		content: 'Partial...',
		incomplete: true
	}).conversations;

	const retry = prepareRetryMessages(getThreadForGame(convs, GAME_A.id).messages);
	assert.equal(retry.ok, true);
	assert.equal(retry.nextMessages.length, 1);
	assert.equal(retry.lastUserPrompt, 'Hint for Stormveil?');

	const unconfirmedClear = clearThreadWithConfirmation(convs, GAME_A.id);
	assert.equal(unconfirmedClear.ok, false);
	assert.equal(unconfirmedClear.requiresConfirmation, true);

	const confirmedClear = clearThreadWithConfirmation(convs, GAME_A.id, { confirm: true });
	assert.equal(confirmedClear.ok, true);
	assert.equal(getThreadForGame(confirmedClear.conversations, GAME_A.id).messages.length, 0);
});

test('creates checkpoint snapshots and contextual suggested prompts', () => {
	const cp = createCheckpointRecord([], GAME_B.id, {
		chapter: 'Chapter 10',
		mission: 'Twelve Towers',
		location: 'Madagascar'
	}).checkpoint;

	const snap = createCheckpointSnapshot(cp);
	assert.equal(snap?.chapter, 'Chapter 10');
	assert.equal(snap?.location, 'Madagascar');

	const prompts = buildSuggestedPrompts(GAME_B, cp);
	assert.equal(prompts.length, 3);
	assert.match(prompts[0].prompt, /Chapter 10/);
});

test('parses fragmented SSE chunks and handles cancellation, empty responses, and mid-stream errors', async () => {
	// Fragmented SSE across chunks
	const p1 = parseSseChunk('', 'event: delta\ndata: {"content":"Hel');
	assert.equal(p1.events.length, 0);
	const p2 = parseSseChunk(p1.remainder, 'lo"}\n\nevent: done\ndata: {"model":"openrouter/free"}\n\n');
	assert.equal(p2.events.length, 2);
	assert.equal(p2.events[0].data.content, 'Hello');
	assert.equal(p2.events[1].data.model, 'openrouter/free');

	// Buffered strict-mode empty response rejection
	await assert.rejects(
		() =>
			sendCompanionChat(
				{ game: { id: 1 }, messages: [{ role: 'user', content: 'hi' }] },
				{
					fetchFn: async () =>
						new Response(JSON.stringify({ content: '   ' }), {
							status: 200,
							headers: { 'Content-Type': 'application/json' }
						})
				}
			),
		/empty response/i
	);

	// Interrupted mid-stream error preserves partial content and marks incomplete
	const stream = new ReadableStream({
		start(controller) {
			const enc = new TextEncoder();
			controller.enqueue(enc.encode('event: delta\ndata: {"content":"Partial tip"}\n\n'));
			controller.enqueue(
				enc.encode('event: error\ndata: {"detail":"Provider timeout","code":"stream_error"}\n\n')
			);
			controller.close();
		}
	});
	const streamRes = await sendCompanionChat(
		{ game: { id: 1 }, messages: [{ role: 'user', content: 'hi' }] },
		{
			fetchFn: async () =>
				new Response(stream, {
					status: 200,
					headers: { 'Content-Type': 'text/event-stream' }
				})
		}
	);
	assert.equal(streamRes.incomplete, true);
	assert.equal(streamRes.content, 'Partial tip');
	assert.equal(streamRes.error, 'Provider timeout');

	// AbortController cancellation
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(
		() =>
			sendCompanionChat(
				{ game: { id: 1 }, messages: [{ role: 'user', content: 'hi' }] },
				{
					signal: controller.signal,
					fetchFn: async (_url, init) => {
						if (init?.signal?.aborted) {
							throw new DOMException('Aborted', 'AbortError');
						}
						return new Response('{}');
					}
				}
			),
		{ name: 'AbortError' }
	);
});

test('sendCompanionChat and appendMessageToThread preserve verified citations and grounding status', async () => {
	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					'event: delta\ndata: {"content":"Focus on Death Defiance."}\n\n' +
						'event: done\ndata: {"finish_reason":"stop","model":"openrouter/free","grounding_status":"grounded","grounding_note":"Grounded in 1 section","citations":[{"chunk_id":"chk-1","source_id":"src-1","title":"Hades Guide","section_title":"Mirror of Night","chapter_label":"Core","attribution":"Checkpoint AI","license":"CC-BY-4.0","spoiler_level":"none","similarity":0.91}]}\n\n'
				)
			);
			controller.close();
		}
	});

	const res = await sendCompanionChat(
		{ game: { id: 113112 }, messages: [{ role: 'user', content: 'Mirror tips?' }] },
		{
			fetchFn: async () =>
				new Response(stream, {
					status: 200,
					headers: { 'Content-Type': 'text/event-stream' }
				})
		}
	);
	assert.equal(res.groundingStatus, 'grounded');
	assert.equal(res.citations.length, 1);
	assert.equal(res.citations[0].chunk_id, 'chk-1');

	const appended = appendMessageToThread({}, 113112, {
		role: 'assistant',
		content: res.content,
		model: res.model,
		groundingStatus: res.groundingStatus,
		groundingNote: res.groundingNote,
		citations: res.citations
	});
	assert.equal(appended.message.groundingStatus, 'grounded');
	assert.equal(appended.message.citations[0].section_title, 'Mirror of Night');
});
