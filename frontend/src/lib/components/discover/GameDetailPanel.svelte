<script>
	import { modal } from '#lib/utils/modal.js';
	import GameCover from '../app/GameCover.svelte';
	import { Bookmark, Calendar, ExternalLink, Info, MessageSquare, X } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import LibraryActions from '#lib/components/app/LibraryActions.svelte';
	import CheckpointForm from '#lib/components/checkpoints/CheckpointForm.svelte';
	import CheckpointTimeline from '#lib/components/checkpoints/CheckpointTimeline.svelte';

	/**
	 * @type {{
	 *   game: import('#lib/api.js').GameDetail | null,
	 *   loading: boolean,
	 *   error: string | null,
	 *   focusCheckpoint?: boolean,
	 * showHistory?: boolean,
	 *   onClose: () => void,
	 *   onRetry?: () => void
	 * }}
	 */
	let {
		game,
		loading,
		error,
		focusCheckpoint = false,
		showHistory = false,
		onClose,
		onRetry
	} = $props();

	const isOpen = $derived(Boolean(game || loading || error));
	const inLibrary = $derived(game ? libraryStore.hasGame(game.id) : false);
	const gameCheckpoints = $derived(game ? libraryStore.getCheckpoints(game.id) : []);
	let summaryRevealed = $state(false);

	$effect(() => {
		// Reset summary reveal whenever a different game is opened
		game?.id;
		summaryRevealed = false;
	});

	$effect(() => {
		if (!isOpen) return;

		const previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';

		return () => {
			document.documentElement.style.overflow = previousOverflow;
		};
	});
</script>

{#if isOpen}
	<dialog
		{@attach modal}
		oncancel={onClose}
		class="drawer"
		aria-label={game ? `${game.name} details` : 'Game details'}
	>
		<button
			type="button"
			aria-label="Close game details backdrop"
			tabindex="-1"
			onclick={onClose}
			class="flex-1 cursor-default"
		></button>

		<aside
			class="w-full max-w-[610px] bg-[var(--surface)] border-l border-[var(--line)] h-dvh max-h-dvh flex flex-col shadow-2xl"
		>
			<div
				class="shrink-0 flex items-center justify-between gap-4 px-6 sm:px-8 py-4 border-b border-[var(--line)] bg-[var(--surface)]"
			>
				<div class="flex items-center gap-2 text-xs text-[var(--v)]">
					<Info class="w-4 h-4" />
					<span>Game details</span>
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Close details"
					class="p-1.5 border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
				>
					<X class="w-4 h-4" />
				</button>
			</div>

			<div class="flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-6">
				{#if loading}
					<div role="status" aria-label="Loading game details" class="space-y-4 animate-pulse">
						<div class="w-36 aspect-[3/4] bg-[var(--line)]/50"></div>
						<div class="h-7 w-3/4 bg-[var(--line)]/50"></div>
						<div class="h-4 w-1/2 bg-[var(--line)]/40"></div>
						<div class="space-y-2 pt-2">
							<div class="h-4 w-full bg-[var(--line)]/40"></div>
							<div class="h-4 w-full bg-[var(--line)]/40"></div>
							<div class="h-4 w-2/3 bg-[var(--line)]/40"></div>
						</div>
					</div>
				{:else if error}
					<div role="alert" class="p-4 border border-rose-500/40 bg-rose-500/10 space-y-3">
						<p class="text-sm text-[var(--ink)]">{error}</p>
						{#if onRetry}
							<button
								type="button"
								onclick={onRetry}
								class="text-xs px-3 py-1.5 border border-[var(--line)] hover:border-[var(--v)] cursor-pointer"
							>
								Retry
							</button>
						{/if}
					</div>
				{:else if game}
					<div class="flex items-center gap-5">
						<div class="w-[32%] shrink-0"><GameCover {game} eager /></div>
						<div class="space-y-3 min-w-0">
							<h2 class="text-2xl font-bold tracking-tight text-[var(--ink)] leading-tight">
								{game.name}
							</h2>

							<div class="flex items-center gap-2 text-xs text-[var(--mute)]">
								<Calendar class="w-3.5 h-3.5" />
								<span>{game.release_date ?? 'Release date TBA'}</span>
							</div>

							{#if game.genres.length > 0}
								<p class="text-sm text-[var(--mute)]">{game.genres.join(' · ')}</p>
							{/if}
						</div>
					</div>

					{#if game.platforms.length > 0}
						<div class="space-y-2">
							<h3 class="text-xs text-[var(--mute)]">Platforms</h3>
							<p class="text-sm">{game.platforms.map((p) => p.name).join(' · ')}</p>
						</div>
					{/if}

					<div class="space-y-3 py-4 border-t border-[var(--line)]">
						<div class="flex items-center justify-between gap-3">
							<h3 class="text-xs text-[var(--mute)]">Personal Library</h3>
							{#if inLibrary}
								<a
									href={`/companion?gameId=${game.id}`}
									onclick={onClose}
									class="inline-flex items-center gap-1.5 text-xs text-[var(--v)] hover:underline no-underline"
								>
									<MessageSquare class="w-3.5 h-3.5" />
									<span>Ask Companion</span>
								</a>
							{/if}
						</div>
						<LibraryActions {game} />
					</div>

					<!-- Checkpoints Section -->
					<section
						aria-labelledby="drawer-checkpoints-heading"
						class="space-y-4 pt-5 border-t border-[var(--line)]"
					>
						<div class="flex items-center justify-between gap-3">
							<h3
								id="drawer-checkpoints-heading"
								class="inline-flex items-center gap-1.5 text-xs text-[var(--v)]"
							>
								<Bookmark class="w-3.5 h-3.5" />
								<span>Checkpoints</span>
							</h3>
							{#if inLibrary && gameCheckpoints.length > 0}
								<span class="text-xs text-[var(--mute)]">
									{gameCheckpoints.length} logged
								</span>
							{/if}
						</div>

						{#if libraryStore.storageError}
							<p role="alert" class="text-xs text-rose-400">
								{libraryStore.storageError}
							</p>
						{/if}

						{#if inLibrary}
							<details open={focusCheckpoint || !gameCheckpoints.length}>
								<summary class="cursor-pointer text-sm font-semibold mb-4">New checkpoint</summary>
								<CheckpointForm gameId={game.id} autofocus={focusCheckpoint} />
							</details>

							<div
								class="pt-2"
								tabindex="-1"
								{@attach (node) => {
									if (showHistory) node.focus();
								}}
							>
								<CheckpointTimeline gameId={game.id} checkpoints={gameCheckpoints} />
							</div>
						{:else}
							<p class="text-xs text-[var(--mute)]">
								Add this game to your library to log checkpoints and gameplay notes.
							</p>
						{/if}
					</section>

					<div class="space-y-3">
						<div class="flex items-center justify-between gap-3">
							<h3 class="text-xs text-[var(--mute)]">Overview</h3>
							{#if game.summary}
								<button
									type="button"
									aria-expanded={summaryRevealed}
									onclick={() => (summaryRevealed = !summaryRevealed)}
									class="text-xs text-[var(--v)] hover:underline cursor-pointer"
								>
									{summaryRevealed ? 'Hide overview' : 'Reveal overview'}
								</button>
							{/if}
						</div>

						{#if !game.summary}
							<p class="text-sm text-[var(--mute)]">
								No overview is currently available for this title.
							</p>
						{:else if summaryRevealed}
							<p class="text-sm sm:text-[15px] leading-relaxed text-[var(--mute)]">
								{game.summary}
							</p>
						{:else}
							<div class="p-3.5 border border-[var(--line)] bg-[var(--bg)] space-y-2.5">
								<p class="text-xs text-[var(--mute)] leading-relaxed">
									This summary may contain spoilers.
								</p>
							</div>
						{/if}
					</div>
				{/if}
			</div>

			{#if game?.igdb_url}
				<div
					class="shrink-0 px-6 sm:px-8 py-4 border-t border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-4 text-xs text-[var(--mute)]"
				>
					<span>Source: IGDB</span>
					<a
						href={game.igdb_url}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center gap-1.5 font-semibold text-[var(--v)] hover:underline"
					>
						<span>View on IGDB</span>
						<ExternalLink class="w-3.5 h-3.5" />
					</a>
				</div>
			{/if}
		</aside>
	</dialog>
{/if}
