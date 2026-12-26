<script>
	import { Bookmark, Check, Flag, MapPin, X } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import { CHECKPOINT_LIMITS } from '#lib/stores/storageAdapter.js';
	import { validateCheckpointInput } from '#lib/stores/checkpointContext.js';

	/**
	 * @type {{
	 *   gameId: number,
	 *   mode?: 'create' | 'edit',
	 *   checkpointId?: string | null,
	 *   initial?: import('#lib/stores/checkpointContext.js').CheckpointInput | null,
	 *   autofocus?: boolean,
	 *   onSaved?: (checkpoint: import('#lib/stores/storageAdapter.js').Checkpoint) => void,
	 *   onCancel?: () => void
	 * }}
	 */
	let {
		gameId,
		mode = 'create',
		checkpointId = null,
		initial = null,
		autofocus = false,
		onSaved,
		onCancel
	} = $props();

	let chapter = $state('');
	let mission = $state('');
	let location = $state('');
	let note = $state('');
	let saving = $state(false);
	/** @type {string | null} */
	let formError = $state(null);
	/** @type {Partial<Record<'chapter' | 'mission' | 'location' | 'note', string>>} */
	let fieldErrors = $state({});

	/** @type {HTMLInputElement | null} */
	let chapterInputEl = $state(null);

	const uid = $derived(mode === 'edit' && checkpointId ? `edit-${checkpointId}` : `create-${gameId}`);

	$effect(() => {
		if (initial) {
			chapter = initial.chapter ?? '';
			mission = initial.mission ?? '';
			location = initial.location ?? '';
			note = initial.note ?? '';
		} else if (mode === 'create') {
			chapter = '';
			mission = '';
			location = '';
			note = '';
		}
		formError = null;
		fieldErrors = {};
	});

	$effect(() => {
		if (autofocus && chapterInputEl) {
			chapterInputEl.focus();
		}
	});

	/**
	 * @param {SubmitEvent} event
	 */
	async function handleSubmit(event) {
		event.preventDefault();
		if (saving) return;

		const input = { chapter, mission, location, note };
		const validation = validateCheckpointInput(input);
		if (!validation.valid) {
			formError = validation.error;
			fieldErrors = validation.fieldErrors;
			return;
		}

		saving = true;
		formError = null;
		fieldErrors = {};

		const result =
			mode === 'edit' && checkpointId
				? await libraryStore.updateCheckpoint(checkpointId, input)
				: await libraryStore.addCheckpoint(gameId, input);

		saving = false;

		if (!result.ok || !result.checkpoint) {
			formError = result.error ?? 'Unable to save checkpoint.';
			return;
		}

		if (mode === 'create') {
			chapter = '';
			mission = '';
			location = '';
			note = '';
		}

		onSaved?.(result.checkpoint);
	}
</script>

<form onsubmit={handleSubmit} class="space-y-3" novalidate>
	<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
		<div class="space-y-1">
			<label
				for={`cp-chapter-${uid}`}
				class="flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
			>
				<Bookmark class="w-3 h-3" />
				<span>Chapter / Act</span>
			</label>
			<input
				bind:this={chapterInputEl}
				id={`cp-chapter-${uid}`}
				name="chapter"
				type="text"
				maxlength={CHECKPOINT_LIMITS.chapter}
				bind:value={chapter}
				placeholder="e.g. Ch. 10: Twelve Towers"
				aria-invalid={Boolean(fieldErrors.chapter)}
				class="w-full px-2.5 py-2 bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--v)] focus:outline-none text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--mute)]/70"
			/>
		</div>

		<div class="space-y-1">
			<label
				for={`cp-mission-${uid}`}
				class="flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
			>
				<Flag class="w-3 h-3" />
				<span>Mission / Quest</span>
			</label>
			<input
				id={`cp-mission-${uid}`}
				name="mission"
				type="text"
				maxlength={CHECKPOINT_LIMITS.mission}
				bind:value={mission}
				placeholder="e.g. Ranni’s Questline"
				aria-invalid={Boolean(fieldErrors.mission)}
				class="w-full px-2.5 py-2 bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--v)] focus:outline-none text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--mute)]/70"
			/>
		</div>
	</div>

	<div class="space-y-1">
		<label
			for={`cp-location-${uid}`}
			class="flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
		>
			<MapPin class="w-3 h-3" />
			<span>Location</span>
		</label>
		<input
			id={`cp-location-${uid}`}
			name="location"
			type="text"
			maxlength={CHECKPOINT_LIMITS.location}
			bind:value={location}
			placeholder="e.g. Limgrave — Stormveil Castle"
			aria-invalid={Boolean(fieldErrors.location)}
			class="w-full px-2.5 py-2 bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--v)] focus:outline-none text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--mute)]/70"
		/>
	</div>

	<div class="space-y-1">
		<div class="flex items-center justify-between gap-2">
			<label
				for={`cp-note-${uid}`}
				class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
			>
				Gameplay Notes
			</label>
			{#if note.length > CHECKPOINT_LIMITS.note - 200}
				<span class="font-mono-meta text-[10px] text-[var(--mute)]">
					{note.length}/{CHECKPOINT_LIMITS.note}
				</span>
			{/if}
		</div>
		<textarea
			id={`cp-note-${uid}`}
			name="note"
			rows="2"
			maxlength={CHECKPOINT_LIMITS.note}
			bind:value={note}
			placeholder="What were you doing or planning next?"
			aria-invalid={Boolean(fieldErrors.note)}
			class="w-full px-2.5 py-2 bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--v)] focus:outline-none text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--mute)]/70 resize-y"
		></textarea>
	</div>

	{#if formError}
		<p role="alert" class="text-xs text-rose-400">
			{formError}
		</p>
	{/if}

	<div class="flex flex-wrap items-center gap-2 pt-0.5">
		<button
			type="submit"
			disabled={saving}
			class="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white disabled:opacity-50 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
		>
			<Check class="w-3.5 h-3.5" />
			<span>{mode === 'edit' ? 'Update Checkpoint' : 'Save Checkpoint'}</span>
		</button>

		{#if onCancel}
			<button
				type="button"
				onclick={onCancel}
				class="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--line)] text-xs font-mono-meta uppercase tracking-wider text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
			>
				<X class="w-3.5 h-3.5" />
				<span>Cancel</span>
			</button>
		{/if}
	</div>
</form>
