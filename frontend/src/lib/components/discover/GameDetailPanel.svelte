<script>
	import { fade } from 'svelte/transition';
	import { Bookmark, Calendar, ExternalLink, Gamepad2, Info, MessageSquare, X } from '@lucide/svelte';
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
	 *   showHistory?: boolean,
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

	/**
	 * @param {KeyboardEvent} event
	 */
	function handleKeydown(event) {
		if (event.key === 'Escape' && isOpen) {
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen}
	<div
		transition:fade={{ duration: 150 }}
		class="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex justify-end"
		role="dialog"
		aria-modal="true"
		aria-label={game ? `${game.name} details` : 'Game details'}
	>
		<button
			type="button"
			aria-label="Close game details backdrop"
			onclick={onClose}
			class="flex-1 cursor-default"
		></button>

		<aside
			class="w-full max-w-lg bg-[var(--surface)] border-l border-[var(--line)] h-dvh max-h-dvh flex flex-col shadow-2xl"
		>
			<div
				class="shrink-0 flex items-center justify-between gap-4 px-6 sm:px-8 py-4 border-b border-[var(--line)] bg-[var(--surface)]"
			>
				<div class="flex items-center gap-2 font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
					<Info class="w-4 h-4" />
					<span>IGDB Metadata</span>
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
					<div class="space-y-4 animate-pulse">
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
					<div class="p-4 border border-rose-500/40 bg-rose-500/10 space-y-3">
						<p class="text-sm text-[var(--ink)]">{error}</p>
						{#if onRetry}
							<button
								type="button"
								onclick={onRetry}
								class="font-mono-meta text-xs uppercase tracking-wider px-3 py-1.5 border border-[var(--line)] hover:border-[var(--v)] cursor-pointer"
							>
								Retry
							</button>
						{/if}
					</div>
				{:else if game}
					<div class="flex flex-col sm:flex-row gap-5 items-start">
						<div class="w-32 sm:w-36 shrink-0 aspect-[3/4] bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
							{#if game.cover_url_2x || game.cover_url}
								<img
									src={game.cover_url_2x || game.cover_url}
									alt={`${game.name} cover artwork`}
									class="w-full h-full object-cover"
								/>
							{:else}
								<div class="w-full h-full flex items-center justify-center text-[var(--mute)]">
									<Gamepad2 class="w-7 h-7 opacity-60" />
								</div>
							{/if}
						</div>

						<div class="space-y-3 min-w-0">
							<h2 class="text-2xl font-bold tracking-tight text-[var(--ink)] leading-tight">
								{game.name}
							</h2>

							<div class="flex items-center gap-2 text-xs font-mono-meta text-[var(--mute)]">
								<Calendar class="w-3.5 h-3.5" />
								<span>{game.release_date ?? 'Release date TBA'}</span>
							</div>

							{#if game.genres.length > 0}
								<div class="flex flex-wrap gap-1.5">
									{#each game.genres as genre}
										<span
											class="text-xs px-2 py-0.5 bg-[var(--v-soft)] text-[var(--v)] font-medium"
										>
											{genre}
										</span>
									{/each}
								</div>
							{/if}
						</div>
					</div>

					{#if game.platforms.length > 0}
						<div class="space-y-2">
							<h3 class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
								Platforms
							</h3>
							<div class="flex flex-wrap gap-1.5">
								{#each game.platforms as platform}
									<span
										class="font-mono-meta text-xs px-2 py-1 border border-[var(--line)] text-[var(--ink)]"
									>
										{platform.name}
									</span>
								{/each}
							</div>
						</div>
					{/if}

					<div class="space-y-3 p-4 border border-[var(--line)] bg-[var(--bg)]">
						<div class="flex items-center justify-between gap-3">
							<h3 class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
								Personal Library
							</h3>
							{#if inLibrary}
								<a
									href={`/companion?gameId=${game.id}`}
									onclick={onClose}
									class="inline-flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)] hover:underline no-underline"
								>
									<MessageSquare class="w-3.5 h-3.5" />
									<span>Ask Companion</span>
								</a>
							{/if}
						</div>
						<LibraryActions {game} />
					</div>

					<!-- Checkpoints Section -->
					<section aria-labelledby="drawer-checkpoints-heading" class="space-y-4 pt-2 border-t border-[var(--line)]">
						<div class="flex items-center justify-between gap-3">
							<h3
								id="drawer-checkpoints-heading"
								class="inline-flex items-center gap-1.5 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)]"
							>
								<Bookmark class="w-3.5 h-3.5" />
								<span>Checkpoints</span>
							</h3>
							{#if inLibrary && gameCheckpoints.length > 0}
								<span class="font-mono-meta text-[11px] text-[var(--mute)]">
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
							<CheckpointForm gameId={game.id} autofocus={focusCheckpoint} />

							<div class="pt-2">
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
							<h3 class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
								Overview
							</h3>
							{#if game.summary}
								<button
									type="button"
									aria-expanded={summaryRevealed}
									onclick={() => (summaryRevealed = !summaryRevealed)}
									class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)] hover:underline cursor-pointer"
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
									IGDB summaries may contain early-game or plot spoilers. Reveal only if you want
									to read the publisher description.
								</p>
								<button
									type="button"
									onclick={() => (summaryRevealed = true)}
									class="font-mono-meta text-xs uppercase tracking-wider px-3 py-1.5 border border-[var(--line)] text-[var(--ink)] hover:border-[var(--v)] hover:text-[var(--v)] transition-colors cursor-pointer"
								>
									Reveal IGDB summary
								</button>
							</div>
						{/if}
					</div>

					<p class="text-xs font-mono-meta text-[var(--mute)] border-l-2 border-[var(--v)] pl-3 py-1">
						Storyline fields and gameplay screenshots are omitted from this view.
					</p>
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
	</div>
{/if}
