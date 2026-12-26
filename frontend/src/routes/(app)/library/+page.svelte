<script>
	import { AlertCircle, Bookmark, Compass, Gamepad2, Library, Plus, Search, X } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import StatusBadge from '#lib/components/app/StatusBadge.svelte';
	import LibraryActions from '#lib/components/app/LibraryActions.svelte';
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
		{ id: /** @type {StatusFilter} */ ('playing'), label: 'Playing', count: libraryStore.counts.playing },
		{ id: /** @type {StatusFilter} */ ('completed'), label: 'Completed', count: libraryStore.counts.completed },
		{ id: /** @type {StatusFilter} */ ('backlog'), label: 'Backlog', count: libraryStore.counts.backlog },
		{ id: /** @type {StatusFilter} */ ('dropped'), label: 'Dropped', count: libraryStore.counts.dropped }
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

	/**
	 * Format a compact single-line label for a game's latest checkpoint.
	 * @param {number} gameId
	 * @returns {string | null}
	 */
	function getLatestCheckpointLabel(gameId) {
		const cp = libraryStore.getLatestCheckpoint(gameId);
		if (!cp) return null;
		return cp.chapter || cp.mission || cp.location || cp.note;
	}

	function clearFilters() {
		activeStatus = 'all';
		searchQuery = '';
	}
</script>

<svelte:head>
	<title>Library — Checkpoint AI</title>
</svelte:head>

<div class="space-y-8">
	<!-- Editorial Header -->
	<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--line)]">
		<div class="space-y-1">
			<p class="font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
				Collection
			</p>
			<h1 class="text-2xl sm:text-3xl font-bold tracking-tight">Personal Library</h1>
			<p class="text-sm sm:text-base text-[var(--mute)]">
				{libraryStore.counts.all === 0
					? 'Track games across Playing, Completed, Backlog, and Dropped statuses.'
					: `${libraryStore.counts.all} ${libraryStore.counts.all === 1 ? 'title' : 'titles'} tracked locally.`}
			</p>
		</div>

		<a
			href="/discover"
			class="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline"
		>
			<Plus class="w-4 h-4" />
			<span>Add games</span>
		</a>
	</section>

	{#if libraryStore.storageError}
		<div
			role="alert"
			class="p-4 border border-rose-500/40 bg-rose-500/10 flex items-center justify-between gap-4"
		>
			<div class="flex items-center gap-3">
				<AlertCircle class="w-4 h-4 text-rose-400 shrink-0" />
				<p class="text-xs sm:text-sm text-[var(--ink)]">{libraryStore.storageError}</p>
			</div>
			<button
				type="button"
				onclick={() => libraryStore.clearError()}
				aria-label="Dismiss storage error"
				class="p-1 text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
			>
				<X class="w-4 h-4" />
			</button>
		</div>
	{/if}

	{#if libraryStore.entries.length === 0}
		<!-- Honest Empty State -->
		<section
			class="border border-dashed border-[var(--line)] bg-[var(--surface)]/60 p-10 sm:p-16 text-center space-y-4"
		>
			<div class="mx-auto w-11 h-11 flex items-center justify-center border border-[var(--line)] text-[var(--mute)]">
				<Library class="w-5 h-5" />
			</div>
			<div class="space-y-1.5 max-w-md mx-auto">
				<h2 class="text-base font-semibold">Your library is empty</h2>
				<p class="text-sm text-[var(--mute)]">
					Search real IGDB metadata in Discover to add your first game.
				</p>
			</div>
			<div>
				<a
					href="/discover"
					class="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline"
				>
					<Compass class="w-4 h-4" />
					<span>Browse Discover</span>
				</a>
			</div>
		</section>
	{:else}
		<!-- Filter Tabs + Search & Sort Controls -->
		<section class="space-y-4">
			<div
				role="tablist"
				aria-label="Filter library by status"
				class="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-3"
			>
				{#each statusTabs as tab}
					<button
						type="button"
						role="tab"
						aria-selected={activeStatus === tab.id}
						onclick={() => (activeStatus = tab.id)}
						class="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors cursor-pointer {activeStatus === tab.id
							? 'bg-[var(--v-soft)] text-[var(--v)] border-[var(--v-ring)]'
							: 'bg-transparent text-[var(--mute)] border-transparent hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)]'}"
					>
						<span>{tab.label}</span>
						<span class="font-mono-meta text-[11px] opacity-80">{tab.count}</span>
					</button>
				{/each}
			</div>

			<div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
				<div class="relative flex-1 max-w-md">
					<label for="library-search" class="sr-only">Filter library by title or genre</label>
					<Search
						class="w-4 h-4 text-[var(--mute)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
					/>
					<input
						id="library-search"
						name="library-q"
						type="text"
						bind:value={searchQuery}
						placeholder="Filter by title or genre..."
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
					<label
						for="library-sort"
						class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)] shrink-0"
					>
						Sort
					</label>
					<select
						id="library-sort"
						name="sort"
						bind:value={sortBy}
						class="px-3 py-2 bg-[var(--surface)] border border-[var(--line)] rounded-sm focus:border-[var(--v)] focus:outline-none text-xs font-mono-meta text-[var(--ink)] cursor-pointer"
					>
						<option value="updated">Recently updated</option>
						<option value="title">Title (A–Z)</option>
						<option value="year">Release year</option>
					</select>
				</div>
			</div>
		</section>

		{#if filteredEntries.length === 0}
			<section class="border border-[var(--line)] bg-[var(--surface)] p-10 text-center space-y-3">
				<p class="text-sm font-medium text-[var(--ink)]">
					No games match your current filter.
				</p>
				<button
					type="button"
					onclick={clearFilters}
					class="font-mono-meta text-xs uppercase tracking-wider px-3.5 py-2 border border-[var(--line)] hover:border-[var(--v)] cursor-pointer"
				>
					Clear filters
				</button>
			</section>
		{:else}
			<!-- Concept B: Cover-First 3:4 Editorial Library Grid -->
			<section class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
				{#each filteredEntries as entry (entry.id)}
					<article
						class="group flex flex-col border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--v)]/60 transition-colors"
					>
						<button
							type="button"
							onclick={() => (selectedId = entry.id)}
							class="text-left flex-1 flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--v)]"
						>
							<div class="relative aspect-[3/4] w-full overflow-hidden bg-[var(--bg)] border-b border-[var(--line)]">
								{#if entry.cover_url}
									<img
										src={entry.cover_url}
										srcset={entry.cover_url_2x
											? `${entry.cover_url} 1x, ${entry.cover_url_2x} 2x`
											: undefined}
										alt={`${entry.name} cover artwork`}
										loading="lazy"
										class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
									/>
								{:else}
									<div class="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-[var(--mute)]">
										<Gamepad2 class="w-7 h-7 opacity-60" />
										<span class="font-mono-meta text-[11px] uppercase tracking-wider">No cover</span>
									</div>
								{/if}

								{#if entry.release_year}
									<span
										class="absolute top-2.5 right-2.5 px-2 py-0.5 bg-[#0b0c11]/80 text-[#ecedf2] font-mono-meta text-[11px]"
									>
										{entry.release_year}
									</span>
								{/if}
							</div>

							<div class="p-3.5 space-y-2 w-full">
								<div class="flex items-start justify-between gap-2">
									<h2 class="font-semibold text-sm sm:text-[15px] leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--v)] transition-colors">
										{entry.name}
									</h2>
								</div>
								{#if entry.genres.length > 0}
									<p class="text-xs text-[var(--mute)] truncate">
										{entry.genres.slice(0, 2).join(' · ')}
									</p>
								{/if}
								<div>
									<StatusBadge status={entry.status} />
								</div>
								{#if getLatestCheckpointLabel(entry.id)}
									<p class="flex items-center gap-1.5 text-xs text-[var(--mute)] pt-0.5 truncate">
										<Bookmark class="w-3 h-3 shrink-0 text-[var(--v)]" />
										<span class="truncate">{getLatestCheckpointLabel(entry.id)}</span>
									</p>
								{/if}
							</div>
						</button>

						<div class="px-3.5 py-2.5 border-t border-[var(--line)]">
							<LibraryActions game={entry} compact={true} />
						</div>
					</article>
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
