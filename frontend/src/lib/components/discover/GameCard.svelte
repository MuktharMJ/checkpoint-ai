<script>
	import { Gamepad2 } from '@lucide/svelte';

	/**
	 * @type {{
	 *   game: import('#lib/api.js').GameSummary,
	 *   selected?: boolean,
	 *   onSelect: (game: import('#lib/api.js').GameSummary) => void
	 * }}
	 */
	let { game, selected = false, onSelect } = $props();
</script>

<button
	type="button"
	onclick={() => onSelect(game)}
	aria-pressed={selected}
	class="group text-left flex flex-col border transition-colors duration-200 cursor-pointer bg-[var(--surface)] hover:bg-[var(--surface-elevated)] {selected
		? 'border-[var(--v)] ring-1 ring-[var(--v)]'
		: 'border-[var(--line)] hover:border-[var(--v)]/60'}"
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

	<div class="p-3.5 flex-1 flex flex-col justify-between gap-2">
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
