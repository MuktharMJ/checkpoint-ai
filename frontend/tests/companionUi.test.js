import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSafeMarkdown, sanitizeLinkUrl } from '../src/lib/utils/safeMarkdown.js';
import { resolveCompanionGame } from '../src/lib/stores/companionSelection.js';

test('sanitizeLinkUrl allows http/https and rejects javascript/data protocols', () => {
	assert.equal(sanitizeLinkUrl('https://www.igdb.com/games/hades'), 'https://www.igdb.com/games/hades');
	assert.equal(sanitizeLinkUrl('http://localhost:8000/health'), 'http://localhost:8000/health');
	assert.equal(sanitizeLinkUrl('javascript:alert(1)'), null);
	assert.equal(sanitizeLinkUrl('data:text/html,<script>alert(1)</script>'), null);
	assert.equal(sanitizeLinkUrl('not-a-url'), null);
});

test('parseSafeMarkdown parses headings, lists, blockquotes, code blocks, and safe inline tokens', () => {
	const md = [
		'# Next Objective',
		'',
		'Head toward **Avery Mansion** and check the *balcony* with `R3`.',
		'',
		'> Stay alert near the courtyard.',
		'',
		'- Check the side passage',
		'- Inspect the [IGDB entry](https://www.igdb.com) and ignore [bad](javascript:alert(1))',
		'',
		'1. First step',
		'2. Second step',
		'',
		'```text',
		'Chapter 12 -> Courtyard',
		'```'
	].join('\n');

	const blocks = parseSafeMarkdown(md);
	assert.equal(blocks.length, 6);
	assert.equal(blocks[0].type, 'heading');
	assert.equal(blocks[1].type, 'paragraph');
	assert.equal(blocks[2].type, 'blockquote');
	assert.equal(blocks[3].type, 'unordered_list');
	assert.equal(blocks[4].type, 'ordered_list');
	assert.equal(blocks[5].type, 'code_block');

	// Verify dangerous link was downgraded to plain text
	if (blocks[3].type === 'unordered_list') {
		const secondItem = blocks[3].items[1];
		const links = secondItem.filter((t) => t.type === 'link');
		assert.equal(links.length, 1);
		assert.equal(links[0].href, 'https://www.igdb.com/');
	}
});

test('parseSafeMarkdown treats raw HTML as plain text and handles empty inputs', () => {
	assert.deepEqual(parseSafeMarkdown(''), []);
	assert.deepEqual(parseSafeMarkdown('   \n  '), []);

	const blocks = parseSafeMarkdown('<script>alert("xss")</script>');
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0].type, 'paragraph');
	if (blocks[0].type === 'paragraph') {
		assert.equal(blocks[0].tokens[0].text, '<script>alert("xss")</script>');
	}
});

test('resolveCompanionGame selects requested game, falls back to Playing, and flags invalid IDs', () => {
	const entries = [
		{ id: 10, name: 'Hades', status: 'completed' },
		{ id: 20, name: 'Uncharted 4', status: 'playing' },
		{ id: 30, name: 'Elden Ring', status: 'backlog' }
	];
	const continuePlaying = [entries[1]];

	const direct = resolveCompanionGame(entries, continuePlaying, '30');
	assert.equal(direct.game?.id, 30);
	assert.equal(direct.invalidRequestedId, false);

	const autoPlaying = resolveCompanionGame(entries, continuePlaying, null);
	assert.equal(autoPlaying.game?.id, 20);
	assert.equal(autoPlaying.invalidRequestedId, false);

	const invalidNum = resolveCompanionGame(entries, continuePlaying, '99999');
	assert.equal(invalidNum.game?.id, 20);
	assert.equal(invalidNum.invalidRequestedId, true);

	const nonNumeric = resolveCompanionGame(entries, continuePlaying, 'abc');
	assert.equal(nonNumeric.game?.id, 20);
	assert.equal(nonNumeric.invalidRequestedId, true);

	const empty = resolveCompanionGame([], [], '10');
	assert.equal(empty.game, null);
	assert.equal(empty.invalidRequestedId, true);
});
