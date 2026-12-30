<script>
	import { createCheckpointRecord } from '#lib/stores/checkpointContext.js';
	import { CHECKPOINT_LIMITS } from '#lib/stores/storageAdapter.js';
	import { BookmarkPlus, Clock, RotateCcw } from '@lucide/svelte';

	const PRESETS = {
		linear: {
			label: 'Linear campaign',
			chapter: 'Chapter 10 · Twelve Towers',
			location: 'Madagascar Ridge',
			note: 'Winch puzzle across the wooden bridge before climbing the outer tower.'
		},
		openWorld: {
			label: 'Open world',
			chapter: 'Stormveil Approach',
			location: 'Castle Tunnel Grace',
			note: 'Explore Weeping Peninsula for Sacred Tears before challenging Margit phase two.'
		}
	};

	const SEEDED_TIMELINE = [
		{
			id: 'demo-seed-2',
			gameId: 1,
			chapter: 'Chapter 07 · Bell Ridge',
			mission: null,
			location: 'East Cliff Pulley',
			note: 'Grabbed the iron grapple key inside the watchman shed.',
			createdAt: '2026-12-27T18:40:00.000Z',
			updatedAt: '2026-12-27T18:40:00.000Z'
		},
		{
			id: 'demo-seed-1',
			gameId: 1,
			chapter: 'Chapter 03 · Harbour Lock',
			mission: null,
			location: 'Sunken Drydock',
			note: 'Followed orange buoy tether; left skiff moored at ladder two.',
			createdAt: '2026-12-24T20:15:00.000Z',
			updatedAt: '2026-12-24T20:15:00.000Z'
		}
	];

	let chapter = $state(PRESETS.linear.chapter);
	let location = $state(PRESETS.linear.location);
	let note = $state(PRESETS.linear.note);
	let records = $state(
		/** @type {import('#lib/stores/storageAdapter.js').Checkpoint[]} */ ([...SEEDED_TIMELINE])
	);
	let error = $state('');

	const dateFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

	/** @param {string} iso */
	function formatDate(iso) {
		try {
			return dateFormatter.format(new Date(iso));
		} catch {
			return '';
		}
	}

	/** @param {'linear' | 'openWorld'} key */
	function applyPreset(key) {
		const preset = PRESETS[key];
		chapter = preset.chapter;
		location = preset.location;
		note = preset.note;
		error = '';
	}

	function save() {
		const result = createCheckpointRecord(records, 1, { chapter, location, note });
		if (!result.ok || !result.checkpoint) {
			error = result.error || 'Enter a chapter, location, or note.';
			return;
		}
		records = [result.checkpoint, ...records];
		chapter = '';
		location = '';
		note = '';
		error = '';
	}
</script>

<section id="demo">
	<div class="wrap demo">
		<div class="intro reveal">
			<div class="eyebrow">Checkpoint journey demo</div>
			<h2>Leave a note for your next session.</h2>
			<p>
				Load a sample preset or log your own chapter, region, and next move. Watch your trail update
				chronologically without completion-percentage guesswork.
			</p>
			<div class="presets" role="group" aria-label="Sample checkpoint presets">
				<button type="button" class="preset-btn" onclick={() => applyPreset('linear')}>
					{PRESETS.linear.label}
				</button>
				<button type="button" class="preset-btn" onclick={() => applyPreset('openWorld')}>
					{PRESETS.openWorld.label}
				</button>
			</div>
			<p class="fine">This in-memory demo resets when you leave the page.</p>
		</div>

		<div class="example reveal">
			<form
				onsubmit={(e) => {
					e.preventDefault();
					save();
				}}
			>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<label for="demo-chapter">
						Chapter or region<input
							id="demo-chapter"
							name="demo-chapter"
							bind:value={chapter}
							maxlength={CHECKPOINT_LIMITS.chapter}
							placeholder="Where did you stop?"
						/>
					</label>
					<label for="demo-location">
						Location or grace<input
							id="demo-location"
							name="demo-location"
							bind:value={location}
							maxlength={CHECKPOINT_LIMITS.location}
							placeholder="Optional landmark"
						/>
					</label>
				</div>
				<label for="demo-note">
					Session note<textarea
						id="demo-note"
						name="demo-note"
						bind:value={note}
						maxlength={CHECKPOINT_LIMITS.note}
						rows="2"
						placeholder="What do you want to remember next time?"></textarea>
				</label>
				{#if error}<p role="alert" class="text-sm text-[var(--danger)]">{error}</p>{/if}
				<div class="flex flex-wrap items-center gap-4">
					<button class="button"><BookmarkPlus size={17} />Save checkpoint</button>
					{#if records.length}
						<button
							type="button"
							class="flex items-center gap-2 text-sm text-[var(--mute)] hover:text-[var(--ink)]"
							onclick={() => {
								records = [];
								chapter = '';
								location = '';
								note = '';
								error = '';
							}}
						>
							<RotateCcw size={14} />Clear
						</button>
					{:else}
						<button
							type="button"
							class="flex items-center gap-2 text-sm text-[var(--v)] hover:underline"
							onclick={() => (records = [...SEEDED_TIMELINE])}
						>
							Restore sample trail
						</button>
					{/if}
				</div>
			</form>

			<ol aria-live="polite">
				{#each records as record, i (record.id)}
					<li class="cp-stagger-in">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<strong>
								{record.chapter || record.location || 'Checkpoint ' + (records.length - i)}
							</strong>
							<span class="inline-flex items-center gap-1.5 text-xs text-[var(--mute)]">
								<Clock size={12} />{formatDate(record.createdAt)}
								{#if i === 0}<small>Latest</small>{/if}
							</span>
						</div>
						{#if record.location && record.chapter}
							<span class="block text-xs text-[var(--mute)] mt-0.5">{record.location}</span>
						{/if}
						{#if record.note}<p>{record.note}</p>{/if}
					</li>
				{/each}
			</ol>
		</div>
	</div>
</section>

<style>
	section {
		background: light-dark(#e9e8e2, #191a1d);
	}
	.demo {
		padding-block: clamp(64px, 9vw, 140px);
		display: grid;
		grid-template-columns: 0.92fr 1.08fr;
		gap: clamp(32px, 6vw, 84px);
		align-items: start;
	}
	.intro {
		align-self: start;
		position: sticky;
		top: 10vh;
	}
	h2 {
		font-size: clamp(2.4rem, 4.6vw, 4.6rem);
		line-height: 1.04;
		font-weight: 560;
		letter-spacing: -0.06em;
		margin-block: 22px;
	}
	p {
		color: var(--mute);
		max-width: 39ch;
		font-size: 1.04rem;
	}
	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 20px;
	}
	.preset-btn {
		padding: 6px 13px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: 0.78rem;
		font-weight: 550;
		color: var(--ink);
	}
	.preset-btn:hover {
		border-color: var(--v);
		color: var(--v);
	}
	.fine {
		font-size: 0.82rem;
		margin-top: 1.15rem;
	}
	.example {
		background: var(--surface);
		padding: clamp(20px, 3.2vw, 44px);
		border-radius: 14px;
		box-shadow:
			0 20px 60px -30px #0003,
			inset 0 1px #ffffff24;
	}
	form {
		display: grid;
		gap: 18px;
	}
	label {
		display: grid;
		gap: 7px;
		font-size: 0.875rem;
		font-weight: 555;
	}
	input,
	textarea {
		font-size: 1rem;
		font-weight: 400;
		padding: 11px 12px;
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 7px;
		resize: vertical;
		width: 100%;
	}
	ol:not(:empty) {
		margin: 30px 0 0 5px;
		border-left: 1px solid var(--line);
		padding-left: 0;
		list-style: none;
	}
	li {
		padding: 0 0 22px 22px;
		position: relative;
		overflow-wrap: anywhere;
	}
	li:before {
		content: '';
		position: absolute;
		background: var(--field);
		border-radius: 50%;
		width: 11px;
		height: 11px;
		top: 6px;
		left: -6px;
	}
	li:first-child:before {
		background: var(--signal);
		box-shadow: 0 0 0 4px var(--v-soft);
	}
	li p {
		font-size: 0.92rem;
		margin-top: 4px;
		white-space: pre-wrap;
	}
	small {
		color: var(--v);
		font-weight: 600;
		margin-left: 4px;
	}
	@media (max-width: 860px) {
		.demo {
			grid-template-columns: 1fr;
			gap: 32px;
		}
		.intro {
			position: static;
		}
	}
</style>
