<script>
	import { Bookmark, Clock, Flag, MapPin, Pencil, Trash2 } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import CheckpointForm from '#lib/components/checkpoints/CheckpointForm.svelte';

	/**
	 * @type {{
	 *   gameId: number,
	 *   checkpoints: import('#lib/stores/storageAdapter.js').Checkpoint[]
	 * }}
	 */
	let { gameId, checkpoints } = $props();

	/** @type {string | null} */
	let editingId = $state(null);
	/** @type {string | null} */
	let confirmingDeleteId = $state(null);
	/** @type {string | null} */
	let deleteError = $state(null);

	const dateFormatter = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	/**
	 * @param {string} iso
	 */
	function formatTimestamp(iso) {
		try {
			return dateFormatter.format(new Date(iso));
		} catch {
			return iso;
		}
	}

	/**
	 * @param {string} checkpointId
	 */
	async function handleDelete(checkpointId) {
		deleteError = null;
		const res = await libraryStore.deleteCheckpoint(checkpointId);
		if (!res.ok) {
			deleteError = res.error ?? 'Failed to delete checkpoint.';
			return;
		}
		confirmingDeleteId = null;
	}
</script>

{#if deleteError}
	<p role="alert" class="text-xs text-rose-400 mb-3">
		{deleteError}
	</p>
{/if}

{#if checkpoints.length === 0}
	<p class="text-xs sm:text-sm text-[var(--mute)] py-2">
		No checkpoints logged yet. Save your current chapter, mission, or location above.
	</p>
{:else}
	<ol class="relative border-l border-[var(--line)] ml-2 space-y-5 list-none pl-5 my-1">
		{#each checkpoints as cp, i (cp.id)}
			<li class="relative">
				<!-- Timeline marker (latest uses desaturated blue accent) -->
				<span
					aria-hidden="true"
					class="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rotate-45 border {i === 0
						? 'bg-[var(--v)] border-[var(--v)]'
						: 'bg-[var(--surface)] border-[var(--line)]'}"
				></span>

				{#if editingId === cp.id}
					<div class="pb-1">
						<CheckpointForm
							{gameId}
							mode="edit"
							checkpointId={cp.id}
							initial={{
								chapter: cp.chapter,
								mission: cp.mission,
								location: cp.location,
								note: cp.note
							}}
							onSaved={() => (editingId = null)}
							onCancel={() => (editingId = null)}
						/>
					</div>
				{:else}
					<div class="space-y-2">
						<div class="flex items-start justify-between gap-2">
							<div class="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-meta text-[11px] text-[var(--mute)]">
								<span class="inline-flex items-center gap-1">
									<Clock class="w-3 h-3" />
									<time datetime={cp.createdAt}>{formatTimestamp(cp.createdAt)}</time>
								</span>
								{#if i === 0}
									<span class="text-[var(--v)] uppercase tracking-wider">Latest</span>
								{/if}
								{#if cp.updatedAt !== cp.createdAt}
									<span class="opacity-75">(edited)</span>
								{/if}
							</div>

							<div class="flex items-center gap-1 shrink-0">
								{#if confirmingDeleteId === cp.id}
									<button
										type="button"
										onclick={() => handleDelete(cp.id)}
										class="px-2 py-0.5 text-[10px] font-mono-meta uppercase tracking-wider bg-rose-500/15 text-rose-400 border border-rose-500/40 hover:bg-rose-500/25 cursor-pointer"
									>
										Confirm
									</button>
									<button
										type="button"
										onclick={() => (confirmingDeleteId = null)}
										class="px-2 py-0.5 text-[10px] font-mono-meta uppercase tracking-wider text-[var(--mute)] border border-[var(--line)] hover:text-[var(--ink)] cursor-pointer"
									>
										Cancel
									</button>
								{:else}
									<button
										type="button"
										onclick={() => {
											confirmingDeleteId = null;
											editingId = cp.id;
										}}
										aria-label="Edit checkpoint"
										title="Edit checkpoint"
										class="p-1 text-[var(--mute)] hover:text-[var(--v)] transition-colors cursor-pointer"
									>
										<Pencil class="w-3.5 h-3.5" />
									</button>
									<button
										type="button"
										onclick={() => (confirmingDeleteId = cp.id)}
										aria-label="Delete checkpoint"
										title="Delete checkpoint"
										class="p-1 text-[var(--mute)] hover:text-rose-400 transition-colors cursor-pointer"
									>
										<Trash2 class="w-3.5 h-3.5" />
									</button>
								{/if}
							</div>
						</div>

						{#if cp.chapter || cp.mission || cp.location}
							<div class="flex flex-wrap gap-1.5">
								{#if cp.chapter}
									<span class="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 bg-[var(--v-soft)] text-[var(--v)]">
										<Bookmark class="w-3 h-3 shrink-0" />
										<span>{cp.chapter}</span>
									</span>
								{/if}
								{#if cp.mission}
									<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 border border-[var(--line)] text-[var(--ink)]">
										<Flag class="w-3 h-3 shrink-0 text-[var(--mute)]" />
										<span>{cp.mission}</span>
									</span>
								{/if}
								{#if cp.location}
									<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 border border-[var(--line)] text-[var(--mute)]">
										<MapPin class="w-3 h-3 shrink-0" />
										<span>{cp.location}</span>
									</span>
								{/if}
							</div>
						{/if}

						{#if cp.note}
							<p class="text-xs sm:text-sm text-[var(--ink)]/90 leading-relaxed whitespace-pre-wrap break-words">
								{cp.note}
							</p>
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ol>
{/if}
