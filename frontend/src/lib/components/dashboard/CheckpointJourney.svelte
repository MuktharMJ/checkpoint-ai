<script>
	import { ArrowRight, AudioLines, Bookmark, Clock, Plus } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';

	/**
	 * @type {{
	 *   game: import('#lib/stores/storageAdapter.js').LibraryEntry,
	 *   onLogCheckpoint: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void,
	 *   onViewJourney: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void,
	 *   onAskCompanion?: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void
	 * }}
	 */
	let { game, onLogCheckpoint, onViewJourney, onAskCompanion } = $props();

	const checkpoints = $derived(libraryStore.getCheckpoints(game.id));
	// Chronological oldest -> newest for visible trail (last 4 milestones)
	const recentMilestones = $derived(checkpoints.slice(0, 4).toReversed());
	const latestId = $derived(checkpoints[0]?.id ?? null);

	const shortDateFormatter = new Intl.DateTimeFormat(undefined, {
		month: 'short',
		day: 'numeric'
	});

	/**
	 * @param {string} iso
	 */
	function formatShortDate(iso) {
		try {
			return shortDateFormatter.format(new Date(iso));
		} catch {
			return iso;
		}
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').Checkpoint} cp
	 */
	function primaryTitle(cp) {
		return cp.chapter || cp.mission || cp.location || 'Checkpoint';
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').Checkpoint} cp
	 */
	function secondaryMeta(cp) {
		const parts = [];
		if (cp.mission && cp.mission !== primaryTitle(cp)) parts.push(cp.mission);
		if (cp.location && cp.location !== primaryTitle(cp)) parts.push(cp.location);
		return parts.join(' · ');
	}
</script>

<section aria-labelledby="checkpoint-journey-heading" class="space-y-6">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="space-y-1">
			<h2 id="checkpoint-journey-heading" class="section-heading text-[var(--ink)]">
				Checkpoint history
			</h2>
		</div>

		<div class="flex flex-wrap items-center gap-4">
			{#if checkpoints.length > 0}
				<button
					type="button"
					onclick={() => onViewJourney(game)}
					class="inline-flex items-center gap-1.5 text-xs text-[var(--mute)] hover:text-[var(--ink)] transition-colors cursor-pointer"
				>
					<span>Full history ({checkpoints.length})</span>
					<ArrowRight class="w-3.5 h-3.5" />
				</button>
			{/if}
			{#if onAskCompanion}
				<button
					type="button"
					onclick={() => onAskCompanion(game)}
					class="inline-flex items-center gap-1.5 text-xs text-[var(--mute)] hover:text-[var(--ink)] transition-colors cursor-pointer"
				>
					<AudioLines class="w-3.5 h-3.5 text-[var(--v)]" />
					<span>Ask companion</span>
				</button>
			{/if}
			<button
				type="button"
				onclick={() => onLogCheckpoint(game)}
				class="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--v)] hover:underline cursor-pointer"
			>
				<Plus class="w-3.5 h-3.5" />
				<span>Log checkpoint</span>
			</button>
		</div>
	</div>

	{#if recentMilestones.length === 0}
		<div
			class="py-8 border-t border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
		>
			<div class="space-y-1 max-w-xl">
				<p class="text-sm font-medium text-[var(--ink)]">No checkpoints yet.</p>
				<p class="text-sm text-[var(--mute)]">
					Your notes will appear here, from your first checkpoint to your latest.
				</p>
			</div>
			<button
				type="button"
				onclick={() => onLogCheckpoint(game)}
				class="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2 rounded-lg glass-panel text-xs font-semibold text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
			>
				<Bookmark class="w-3.5 h-3.5 text-[var(--v)]" />
				<span>Log First Checkpoint</span>
			</button>
		</div>
	{:else}
		<!-- Connected Flowing Timeline (borderless milestones joined along a continuous track) -->
		<div class="relative pt-2">
			<!-- Horizontal connector line on desktop -->
			<div
				aria-hidden="true"
				class="hidden md:block absolute top-[25px] left-0 right-0 h-px bg-[var(--line)]"
			></div>

			<ol class="grid grid-cols-1 md:grid-cols-4 gap-8 md:gap-6 relative">
				{#each recentMilestones as cp, idx (cp.id)}
					<li
						style={`--stagger: ${idx};`}
						class="cp-stagger-in relative pl-6 md:pl-0 md:pt-8 group"
					>
						<!-- Vertical connector line on mobile -->
						<span
							aria-hidden="true"
							class="md:hidden absolute left-[5px] top-2 bottom-0 w-px bg-[var(--line)]"
						></span>

						<!-- Milestone Anchor Dot -->
						<span
							aria-hidden="true"
							class="absolute left-0 md:left-0 top-1.5 md:top-[11px] w-3 h-3 rounded-full border-2 transition-transform duration-300 group-hover:scale-125 {cp.id ===
							latestId
								? 'bg-[var(--v)] border-[var(--v)] shadow-[0_0_0_5px_var(--v-soft)]'
								: 'bg-[var(--bg)] border-[var(--mute)] group-hover:border-[var(--v)]'}"
						></span>

						<button
							type="button"
							onclick={() => onViewJourney(game)}
							class="text-left [overflow-wrap:anywhere] w-full space-y-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--v)] rounded"
						>
							<div class="flex items-center gap-2 text-xs">
								<span class="inline-flex items-center gap-1 text-[var(--mute)]">
									<Clock class="w-3 h-3" />
									<time datetime={cp.createdAt}>{formatShortDate(cp.createdAt)}</time>
								</span>
								{#if cp.id === latestId}
									<span class="text-xs text-[var(--v)] font-semibold"> · Latest </span>
								{/if}
							</div>

							<h3
								class="text-[15px] font-semibold text-[var(--ink)] group-hover:text-[var(--v)] transition-colors leading-snug"
							>
								{primaryTitle(cp)}
							</h3>

							{#if secondaryMeta(cp)}
								<p class="text-xs text-[var(--mute)] line-clamp-1">
									{secondaryMeta(cp)}
								</p>
							{/if}

							{#if cp.note}
								<p class="text-xs text-[var(--mute)] leading-relaxed line-clamp-2 break-words">
									{cp.note}
								</p>
							{/if}
						</button>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
</section>
