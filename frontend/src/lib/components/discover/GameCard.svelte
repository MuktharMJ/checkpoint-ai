<script>
	import { Check, Gamepad2, Plus } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import StatusBadge from '#lib/components/app/StatusBadge.svelte';

	/**
	 * @type {{
	 *   game: import('#lib/api.js').GameSummary,
	 *   selected?: boolean,
	 *   mode?: 'search' | 'library' | 'recent',
	 *   onSelect: (game: import('#lib/api.js').GameSummary) => void
	 * }}
	 */
	let { game, selected = false, mode = 'search', onSelect } = $props();

	const libraryEntry = $derived(libraryStore.getGame(game.id));
</script>

<article
	class="group flex flex-col border transition-colors duration-200 bg-[var(--surface)] hover:bg-[var(--surface-elevated)] {selected
		? 'border-[var(--v)] ring-1 ring-[var(--v)]'
		: 'border-[var(--line)] hover:border-[var(--v)]/60'}"
>
	<button
		type="button"
		onclick={() => onSelect(game)}
		aria-pressed={selected}
		class="text-left flex-1 flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--v)]"
	>
		<div class="relative aspect-[3/4] w-full overflow-hidden bg-[var(--bg)] border-b border-[var(--line)]">
			{#if game.cover_url}
				<img
					src={game.cover_url}
					srcset={game.cover_url_2x ? `${game.cover_url} 1x, ${game.cover_url_2x} 2x` : undefined}
					alt={`${game.name} cover artwork`}
					loading="lazy"
					class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
				/>
			{:else}
				<div class="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center text-[var(--mute)]">
					<Gamepad2 class="w-7 h-7 opacity-60" />
					<span class="font-mono-meta text-[11px] uppercase tracking-wider">No cover</span>
				</div>
			{/if}

			{#if game.release_year}
				<span
					class="absolute top-2.5 right-2.5 px-2 py-0.5 bg-[#0b0c11]/80 text-[#ecedf2] font-mono-meta text-[11px]"
				>
					{game.release_year}
				</span>
			{/if}
		</div>

		<div class="p-3.5 flex-1 flex flex-col justify-between gap-2 w-full">
			<div>
				<h3 class="font-semibold text-sm sm:text-[15px] leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--v)] transition-colors">
					{game.name}
				</h3>
				{#if game.genres.length > 0}
					<p class="text-xs text-[var(--mute)] mt-1 truncate">
						{game.genres.slice(0, 2).join(' · ')}
					</p>
				{/if}
			</div>

			{#if game.platforms.length > 0}
				<div class="flex flex-wrap gap-1 pt-1">
					{#each game.platforms.slice(0, 3) as platform}
						<span
							class="font-mono-meta text-[10px] uppercase tracking-wide px-1.5 py-0.5 border border-[var(--line)] text-[var(--mute)]"
						>
							{platform.abbreviation || platform.name}
						</span>
					{/each}
					{#if game.platforms.length > 3}
						<span class="font-mono-meta text-[10px] text-[var(--mute)] px-1 py-0.5">
							+{game.platforms.length - 3}
						</span>
					{/if}
				</div>
			{/if}
		</div>
	</button>

	<!-- Library Quick Action Footer -->
	<div class="px-3.5 py-2.5 border-t border-[var(--line)] flex items-center justify-between gap-2">
		{#if libraryEntry}
			<StatusBadge status={libraryEntry.status} />
			<span class="inline-flex items-center gap-1 font-mono-meta text-[10px] uppercase tracking-wider text-[var(--mute)]">
				<Check class="w-3 h-3 text-[var(--v)]" />
				<span>In library</span>
			</span>
		{:else}
			<button
				type="button"
				onclick={() => libraryStore.addGame(game, 'backlog')}
				class="w-full inline-flex items-center justify-center gap-1.5 py-1 text-xs font-mono-meta uppercase tracking-wider text-[var(--mute)] hover:text-[var(--v)] transition-colors cursor-pointer"
			>
				<Plus class="w-3.5 h-3.5" />
				<span>Add to library</span>
			</button>
		{/if}
	</div>
</article>
