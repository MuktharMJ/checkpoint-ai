<script>
	import { Plus, Search, X } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import GameCard from '#lib/components/discover/GameCard.svelte';
	import GameDetailPanel from '#lib/components/discover/GameDetailPanel.svelte';

	/** @typedef {'all' | import('#lib/stores/storageAdapter.js').GameStatus} StatusFilter */
	/** @typedef {'updated' | 'title' | 'year'} SortMode */

	/** @type {StatusFilter} */
	let activeStatus = $state('all');
	let searchQuery = $state('');
	/** @type {SortMode} */
	let sortBy = $state('updated');
	/** @type {number | null} */
	let selectedId = $state(null);

	const statusTabs = $derived([
		{ id: /** @type {StatusFilter} */ ('all'), label: 'All', count: libraryStore.counts.all },
		{
			id: /** @type {StatusFilter} */ ('playing'),
			label: 'Playing',
			count: libraryStore.counts.playing
		},
		{
			id: /** @type {StatusFilter} */ ('completed'),
			label: 'Completed',
			count: libraryStore.counts.completed
		},
		{
			id: /** @type {StatusFilter} */ ('backlog'),
			label: 'Backlog',
			count: libraryStore.counts.backlog
		},
		{
			id: /** @type {StatusFilter} */ ('dropped'),
			label: 'Dropped',
			count: libraryStore.counts.dropped
		}
	]);

	const filteredEntries = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();

		const matching = libraryStore.entries.filter((entry) => {
			if (activeStatus !== 'all' && entry.status !== activeStatus) {
				return false;
			}
			if (q) {
				const inName = entry.name.toLowerCase().includes(q);
				const inGenres = entry.genres.some((g) => g.toLowerCase().includes(q));
				return inName || inGenres;
			}
			return true;
		});

		return matching.toSorted((a, b) => {
			if (sortBy === 'title') {
				return a.name.localeCompare(b.name);
			}
			if (sortBy === 'year') {
				return (b.release_year ?? 0) - (a.release_year ?? 0);
			}
			return b.updatedAt.localeCompare(a.updatedAt);
		});
	});

	const selectedGame = $derived(
		selectedId !== null ? (libraryStore.getGame(selectedId) ?? null) : null
	);

	function clearFilters() {
		activeStatus = 'all';
		searchQuery = '';
	}
</script>

<svelte:head>
	<title>Library — Checkpoint AI</title>
</svelte:head>

<div class="space-y-8">
	<section class="page-header">
		<h1 class="page-heading">Library</h1>
		{#if libraryStore.entries.length}<a class="button" href="/discover">
				<Plus size={17} />Add games
			</a>{/if}
	</section>
	{#if !libraryStore.entries.length}
		<section class="empty">
			<h2 class="section-heading">What are you playing?</h2>
			<p>Find a game to start your library. You can also add titles to your backlog for later.</p>
			<a class="button" href="/discover"><Search size={17} />Find your first game</a>
		</section>
	{:else}
		<section class="filters">
			<div role="group" aria-label="Filter library by status">
				{#each statusTabs as tab}
					<button aria-pressed={activeStatus === tab.id} onclick={() => (activeStatus = tab.id)}>
						{tab.label} <span>{tab.count}</span>
					</button>
				{/each}
			</div>
			<div class="flex flex-row items-stretch sm:items-center justify-between gap-3">
				<div class="relative flex-1 min-w-0">
					<label for="library-search" class="sr-only">Filter library by title or genre</label>
					<Search
						class="w-4 h-4 text-[var(--mute)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
					/>
					<input
						id="library-search"
						name="library-q"
						type="text"
						bind:value={searchQuery}
						placeholder="Filter"
						class="w-full pl-9 pr-9 py-2 bg-[var(--surface)] border border-[var(--line)] rounded-sm focus:border-[var(--v)] focus:outline-none text-sm text-[var(--ink)] placeholder:text-[var(--mute)]"
					/>
					{#if searchQuery}
						<button
							type="button"
							onclick={() => (searchQuery = '')}
							aria-label="Clear library filter"
							class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
						>
							<X class="w-3.5 h-3.5" />
						</button>
					{/if}
				</div>

				<div class="flex items-center gap-2">
					<label for="library-sort" class="sr-only"> Sort </label>
					<select
						id="library-sort"
						name="sort"
						bind:value={sortBy}
						class="max-w-[42vw] px-2 py-2 bg-[var(--surface)] border border-[var(--line)] rounded-sm focus:border-[var(--v)] focus:outline-none text-xs text-[var(--ink)] cursor-pointer"
					>
						<option value="updated">Last updated</option>
						<option value="title">Title (A–Z)</option>
						<option value="year">Release year</option>
					</select>
				</div>
			</div>
		</section>

		{#if filteredEntries.length === 0}
			<section class="border border-[var(--line)] bg-[var(--surface)] p-10 text-center space-y-3">
				<p class="text-sm font-medium text-[var(--ink)]">No games match your current filter.</p>
				<button
					type="button"
					onclick={clearFilters}
					class="text-xs px-3.5 py-2 border border-[var(--line)] hover:border-[var(--v)] cursor-pointer"
				>
					Clear filters
				</button>
			</section>
		{:else}
			<section class="shelf" aria-label="Your games">
				{#each filteredEntries as game (game.id)}
					<GameCard
						{game}
						mode="library"
						selected={selectedId === game.id}
						onSelect={() => (selectedId = game.id)}
					/>
				{/each}
			</section>
		{/if}
	{/if}
</div>
<GameDetailPanel
	game={selectedGame}
	loading={false}
	error={null}
	onClose={() => (selectedId = null)}
/>

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 18px;
		border-bottom: 1px solid var(--line);
		padding-bottom: 20px;
	}
	.filters > div:last-child {
		max-width: 100%;
		min-width: 0;
	}
	[role='group'] {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 24px;
	}
	[role='group'] button {
		font-size: 0.92rem;
		color: var(--mute);
		padding-block: 9px;
		font-weight: 520;
		border-bottom: 2px solid transparent;
	}
	[aria-pressed='true'] {
		color: var(--ink) !important;
		border-color: var(--signal) !important;
	}
	span {
		font-size: 0.78rem;
		margin-left: 3px;
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 640px) {
		.filters > div:last-child {
			width: 100%;
		}
		[role='group'] {
			gap: 4px 16px;
		}
	}
	@media (max-width: 355px) {
		.filters > div:last-child {
			flex-direction: column;
		}
		#library-sort {
			width: 100%;
			max-width: none;
		}
	}
</style>
