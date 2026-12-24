<script>
	import { onMount } from 'svelte';
	import {
		AlertCircle,
		ChevronLeft,
		ChevronRight,
		Search,
		X
	} from '@lucide/svelte';
	import { fetchGameDetails, searchGames } from '#lib/api.js';
	import GameCard from '#lib/components/discover/GameCard.svelte';
	import GameDetailPanel from '#lib/components/discover/GameDetailPanel.svelte';

	const PAGE_SIZE = 20;
	const DEBOUNCE_MS = 320;

	let query = $state('');
	let offset = $state(0);
	let hasMore = $state(false);
	/** @type {import('#lib/api.js').GameSummary[]} */
	let games = $state([]);
	let loading = $state(false);
	/** @type {string | null} */
	let error = $state(null);
	let hasSearched = $state(false);

	/** @type {import('#lib/api.js').GameDetail | null} */
	let selectedDetail = $state(null);
	/** @type {number | null} */
	let selectedId = $state(null);
	let detailLoading = $state(false);
	/** @type {string | null} */
	let detailError = $state(null);

	let searchSequence = 0;
	let detailSequence = 0;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let debounceTimer = null;
	/** @type {AbortController | null} */
	let searchController = null;
	/** @type {AbortController | null} */
	let detailController = null;

	/**
	 * Execute a search request while guarding against stale responses.
	 * @param {string} term
	 * @param {number} nextOffset
	 */
	async function runSearch(term, nextOffset) {
		const trimmed = term.trim();
		if (trimmed.length < 2) {
			searchController?.abort();
			searchSequence += 1;
			games = [];
			hasMore = false;
			error = null;
			loading = false;
			hasSearched = false;
			return;
		}

		searchController?.abort();
		searchController = new AbortController();
		const currentSeq = ++searchSequence;

		loading = true;
		error = null;
		hasSearched = true;

		try {
			const data = await searchGames(trimmed, {
				limit: PAGE_SIZE,
				offset: nextOffset,
				signal: searchController.signal
			});

			if (currentSeq !== searchSequence) return;
			games = data.items;
			offset = data.offset;
			hasMore = data.has_more;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			if (currentSeq !== searchSequence) return;
			games = [];
			hasMore = false;
			error = err instanceof Error ? err.message : 'Unable to search IGDB games.';
		} finally {
			if (currentSeq === searchSequence) {
				loading = false;
			}
		}
	}

	/**
	 * @param {Event} event
	 */
	function handleQueryInput(event) {
		const target = /** @type {HTMLInputElement} */ (event.currentTarget);
		query = target.value;
		offset = 0;

		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			runSearch(query, 0);
		}, DEBOUNCE_MS);
	}

	/**
	 * @param {SubmitEvent} event
	 */
	function handleSubmit(event) {
		event.preventDefault();
		if (debounceTimer) clearTimeout(debounceTimer);
		offset = 0;
		runSearch(query, 0);
	}

	function clearSearch() {
		if (debounceTimer) clearTimeout(debounceTimer);
		query = '';
		offset = 0;
		runSearch('', 0);
	}

	/**
	 * @param {number} nextOffset
	 */
	function changePage(nextOffset) {
		if (nextOffset < 0 || loading) return;
		runSearch(query, nextOffset);
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	/**
	 * @param {import('#lib/api.js').GameSummary} summary
	 */
	async function openDetail(summary) {
		detailController?.abort();
		detailController = new AbortController();
		const currentSeq = ++detailSequence;

		selectedId = summary.id;
		selectedDetail = null;
		detailError = null;
		detailLoading = true;

		try {
			const detail = await fetchGameDetails(summary.id, { signal: detailController.signal });
			if (currentSeq !== detailSequence) return;
			selectedDetail = detail;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			if (currentSeq !== detailSequence) return;
			detailError = err instanceof Error ? err.message : 'Failed to load game details.';
		} finally {
			if (currentSeq === detailSequence) {
				detailLoading = false;
			}
		}
	}

	function closeDetail() {
		detailController?.abort();
		detailSequence += 1;
		selectedId = null;
		selectedDetail = null;
		detailError = null;
		detailLoading = false;
	}

	function retryDetail() {
		if (selectedId === null) return;
		const match = games.find((g) => g.id === selectedId);
		if (match) {
			openDetail(match);
		}
	}

	onMount(() => {
		return () => {
			if (debounceTimer) clearTimeout(debounceTimer);
			searchController?.abort();
			detailController?.abort();
		};
	});
</script>

<svelte:head>
	<title>Discover Games — Checkpoint AI</title>
</svelte:head>

<div class="space-y-8">
	<section class="space-y-4">
		<div class="space-y-1">
			<h1 class="text-2xl sm:text-3xl font-bold tracking-tight">Game Discovery</h1>
			<p class="text-sm sm:text-base text-[var(--mute)]">
				Search live IGDB game metadata across platforms. Storyline fields and screenshots are
				omitted from this view.
			</p>
		</div>

		<form onsubmit={handleSubmit} class="relative max-w-2xl" role="search">
			<label for="discover-search" class="sr-only">Search games by title</label>
			<Search
				class="w-4 h-4 text-[var(--mute)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
			/>
			<input
				id="discover-search"
				name="q"
				type="text"
				inputmode="search"
				enterkeyhint="search"
				value={query}
				oninput={handleQueryInput}
				placeholder="Search games by title (e.g. Hades, Elden Ring, Control)..."
				class="w-full pl-10 pr-28 py-3 bg-[var(--surface)] border border-[var(--line)] rounded-sm focus:border-[var(--v)] focus:outline-none text-sm sm:text-base text-[var(--ink)] placeholder:text-[var(--mute)]"
			/>
			{#if query}
				<button
					type="button"
					onclick={clearSearch}
					aria-label="Clear search"
					class="absolute right-20 top-1/2 -translate-y-1/2 p-1 text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
				>
					<X class="w-4 h-4" />
				</button>
			{/if}
			<button
				type="submit"
				class="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors cursor-pointer"
			>
				Search
			</button>
		</form>
	</section>

	{#if error}
		<div
			role="alert"
			class="p-5 border border-rose-500/40 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
		>
			<div class="flex items-start gap-3">
				<AlertCircle class="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
				<div class="space-y-1">
					<p class="text-sm font-semibold text-[var(--ink)]">Unable to fetch games from IGDB</p>
					<p class="text-xs sm:text-sm text-[var(--mute)]">{error}</p>
				</div>
			</div>
			<button
				type="button"
				onclick={() => runSearch(query, offset)}
				class="self-start sm:self-center font-mono-meta text-xs uppercase tracking-wider px-3 py-1.5 border border-[var(--line)] hover:border-[var(--v)] cursor-pointer"
			>
				Retry
			</button>
		</div>
	{:else if loading}
		<div
			aria-label="Loading search results"
			class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5"
		>
			{#each Array.from({ length: 10 }) as _}
				<div class="border border-[var(--line)] bg-[var(--surface)] animate-pulse">
					<div class="aspect-[3/4] bg-[var(--line)]/40"></div>
					<div class="p-3.5 space-y-2">
						<div class="h-4 w-3/4 bg-[var(--line)]/50"></div>
						<div class="h-3 w-1/2 bg-[var(--line)]/40"></div>
					</div>
				</div>
			{/each}
		</div>
	{:else if !hasSearched}
		<div class="border border-dashed border-[var(--line)] p-10 sm:p-14 text-center space-y-2">
			<p class="text-base font-medium text-[var(--ink)]">Start typing at least 2 characters</p>
			<p class="text-sm text-[var(--mute)]">
				Queries are routed securely through the FastAPI backend to IGDB with rate limiting and
				caching.
			</p>
		</div>
	{:else if games.length === 0}
		<div class="border border-[var(--line)] bg-[var(--surface)] p-10 sm:p-14 text-center space-y-2">
			<p class="text-base font-medium text-[var(--ink)]">No games found for “{query.trim()}”</p>
			<p class="text-sm text-[var(--mute)]">Try another title or check your spelling.</p>
		</div>
	{:else}
		<section class="space-y-6">
			<div class="flex items-center justify-between text-xs font-mono-meta text-[var(--mute)]">
				<span>
					Showing {offset + 1}–{offset + games.length} results for “{query.trim()}”
				</span>
				<span>Page {Math.floor(offset / PAGE_SIZE) + 1}</span>
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
				{#each games as game (game.id)}
					<GameCard
						{game}
						selected={selectedId === game.id}
						onSelect={openDetail}
					/>
				{/each}
			</div>

			<div class="flex items-center justify-between pt-4 border-t border-[var(--line)]">
				<button
					type="button"
					disabled={offset === 0 || loading}
					onclick={() => changePage(Math.max(0, offset - PAGE_SIZE))}
					class="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--line)] text-xs font-mono-meta uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--v)] cursor-pointer"
				>
					<ChevronLeft class="w-4 h-4" />
					<span>Previous</span>
				</button>

				<button
					type="button"
					disabled={!hasMore || loading}
					onclick={() => changePage(offset + PAGE_SIZE)}
					class="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--line)] text-xs font-mono-meta uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--v)] cursor-pointer"
				>
					<span>Next</span>
					<ChevronRight class="w-4 h-4" />
				</button>
			</div>
		</section>
	{/if}
</div>

<GameDetailPanel
	game={selectedDetail}
	loading={detailLoading}
	error={detailError}
	onClose={closeDetail}
	onRetry={retryDetail}
/>
