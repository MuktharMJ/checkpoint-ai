<script>
	import {
		AlertTriangle,
		Bookmark,
		Check,
		Copy,
		Gamepad2,
		RotateCcw,
		Send,
		Shield,
		ShieldAlert,
		Square,
		X
	} from '@lucide/svelte';
	import { buildSuggestedPrompts } from '#lib/stores/companionContext.js';
	import SafeMarkdown from './SafeMarkdown.svelte';

	/**
	 * @type {{
	 *   game: import('#lib/stores/storageAdapter.js').LibraryEntry,
	 *   latestCheckpoint: import('#lib/stores/storageAdapter.js').Checkpoint | null,
	 *   thread: import('#lib/stores/storageAdapter.js').ConversationThread,
	 *   isStreaming: boolean,
	 *   streamingGameId: number | null,
	 *   streamingContent: string,
	 *   companionError: string | null,
	 *   storageError: string | null,
	 *   statusInfo: Record<string, any> | null,
	 *   onSend: (text: string) => Promise<any>,
	 *   onRetry: () => Promise<any>,
	 *   onStop: () => void,
	 *   onClearError: () => void
	 * }}
	 */
	let {
		game,
		latestCheckpoint,
		thread,
		isStreaming,
		streamingGameId,
		streamingContent,
		companionError,
		storageError,
		statusInfo,
		onSend,
		onRetry,
		onStop,
		onClearError
	} = $props();

	let draft = $state('');
	/** @type {string | null} */
	let copiedMessageId = $state(null);
	/** @type {HTMLDivElement | null} */
	let scrollContainer = $state(null);
	/** @type {ReturnType<typeof setTimeout> | null} */
	let copyTimer = null;

	const coverSrc = $derived(game.cover_url_2x || game.cover_url);
	const isStreamingThisGame = $derived(isStreaming && streamingGameId === game.id);
	const isStrictMode = $derived(thread.spoilerMode === 'strict');
	const suggestedPrompts = $derived(buildSuggestedPrompts(game, latestCheckpoint));
	const providerDisabled = $derived(statusInfo !== null && statusInfo.enabled === false);
	const canRetry = $derived(
		!isStreamingThisGame && thread.messages.some((m) => m.role === 'user')
	);

	const timeFormatter = new Intl.DateTimeFormat(undefined, {
		timeStyle: 'short'
	});

	/**
	 * @param {string} iso
	 */
	function formatTime(iso) {
		try {
			return timeFormatter.format(new Date(iso));
		} catch {
			return '';
		}
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').CheckpointSnapshot | null} snap
	 */
	function formatSnapshotLabel(snap) {
		if (!snap) return null;
		return snap.chapter || snap.mission || snap.location || null;
	}

	$effect(() => {
		// Reset draft when switching games
		game.id;
		draft = '';
	});

	$effect(() => {
		// Scroll to bottom when messages or standard-mode stream update
		thread.messages.length;
		if (!isStrictMode) {
			streamingContent;
		}
		isStreamingThisGame;

		if (scrollContainer) {
			const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
			scrollContainer.scrollTo({
				top: scrollContainer.scrollHeight,
				behavior: reduced ? 'auto' : 'smooth'
			});
		}
	});

	async function handleSubmit() {
		const trimmed = draft.trim();
		if (!trimmed || isStreamingThisGame || providerDisabled) return;
		draft = '';
		await onSend(trimmed);
	}

	/**
	 * @param {string} promptText
	 */
	async function handleSuggestedClick(promptText) {
		if (isStreamingThisGame || providerDisabled) return;
		await onSend(promptText);
	}

	/**
	 * @param {KeyboardEvent} event
	 */
	function handleKeydown(event) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			handleSubmit();
		}
	}

	/**
	 * @param {string} id
	 * @param {string} text
	 */
	async function copyResponse(id, text) {
		try {
			await navigator.clipboard.writeText(text);
			copiedMessageId = id;
			if (copyTimer) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => {
				copiedMessageId = null;
			}, 1800);
		} catch {
			// Clipboard write denied
		}
	}
</script>

<section
	aria-label={`${game.name} companion conversation`}
	class="flex flex-col border border-[var(--line)] bg-[var(--surface)] min-h-[540px] lg:h-[calc(100dvh-15rem)]"
>
	<!-- Game-Centric Conversation Header -->
	<header class="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[var(--line)] bg-[var(--bg)]/60 flex items-center justify-between gap-3">
		<div class="flex items-center gap-3 min-w-0">
			<div class="w-9 shrink-0 aspect-[3/4] bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
				{#if coverSrc}
					<img src={coverSrc} alt="" aria-hidden="true" class="w-full h-full object-cover" />
				{:else}
					<div class="w-full h-full flex items-center justify-center text-[var(--mute)]">
						<Gamepad2 class="w-4 h-4 opacity-60" />
					</div>
				{/if}
			</div>

			<div class="min-w-0">
				<h2 class="text-sm font-semibold text-[var(--ink)] truncate m-0">{game.name}</h2>
				<p class="text-[11px] font-mono-meta text-[var(--mute)] truncate m-0 flex items-center gap-1.5">
					{#if latestCheckpoint}
						<Bookmark class="w-3 h-3 text-[var(--v)] shrink-0" />
						<span class="truncate">
							{latestCheckpoint.chapter ||
								latestCheckpoint.mission ||
								latestCheckpoint.location ||
								'Checkpoint logged'}
						</span>
					{:else}
						<span>No checkpoint anchored</span>
					{/if}
				</p>
			</div>
		</div>

		<div class="shrink-0 flex items-center gap-2">
			<span
				class="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[var(--line)] bg-[var(--surface)] font-mono-meta text-[11px] uppercase tracking-wider {isStrictMode
					? 'text-[var(--v)]'
					: 'text-amber-500'}"
			>
				{#if isStrictMode}
					<Shield class="w-3 h-3" />
					<span>Strict</span>
				{:else}
					<ShieldAlert class="w-3 h-3" />
					<span>Standard</span>
				{/if}
			</span>
		</div>
	</header>

	<!-- Alerts: Provider Unavailable / Storage Error / Companion Error -->
	{#if providerDisabled}
		<div
			role="status"
			class="shrink-0 px-4 sm:px-5 py-3 border-b border-amber-500/30 bg-amber-500/10 flex items-start gap-2.5 text-xs text-[var(--ink)]"
		>
			<AlertTriangle class="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
			<p class="m-0">
				The AI companion provider is currently unavailable or not configured on the backend. Existing
				conversation history remains readable below.
			</p>
		</div>
	{/if}

	{#if storageError}
		<div
			role="alert"
			class="shrink-0 px-4 sm:px-5 py-3 border-b border-rose-500/30 bg-rose-500/10 flex items-start gap-2.5 text-xs text-[var(--ink)]"
		>
			<AlertTriangle class="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
			<p class="m-0">{storageError}</p>
		</div>
	{/if}

	<!-- Scrollable Message Thread -->
	<div
		bind:this={scrollContainer}
		aria-live="polite"
		class="flex-1 overflow-y-auto px-4 sm:px-5 py-5 space-y-5"
	>
		{#if thread.messages.length === 0 && !isStreamingThisGame}
			<div class="h-full flex flex-col justify-center max-w-xl mx-auto py-6 space-y-6">
				<div class="space-y-2">
					<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)]">
						Ready for {game.name}
					</p>
					<h3 class="text-lg font-semibold tracking-tight text-[var(--ink)] m-0">
						{#if latestCheckpoint}
							Grounded at your latest checkpoint
						{:else}
							Tell the companion where you are
						{/if}
					</h3>
					<p class="text-sm text-[var(--mute)] leading-relaxed m-0">
						{#if latestCheckpoint}
							Responses stay scoped to your recorded progress. Strict mode validates replies before
							displaying them.
						{:else}
							No checkpoint is logged yet. Mention your current chapter, boss, or area so the
							companion can avoid future spoilers.
						{/if}
					</p>
				</div>

				<div class="space-y-2">
					<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)] m-0">
						Suggested prompts
					</p>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
						{#each suggestedPrompts as item}
							<button
								type="button"
								disabled={providerDisabled}
								onclick={() => handleSuggestedClick(item.prompt)}
								class="text-left p-3 border border-[var(--line)] bg-[var(--bg)] hover:border-[var(--v)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed space-y-1"
							>
								<div class="text-xs font-semibold text-[var(--v)]">{item.label}</div>
								<div class="text-xs text-[var(--mute)] line-clamp-2 leading-snug">
									{item.prompt}
								</div>
							</button>
						{/each}
					</div>
				</div>
			</div>
		{:else}
			{#each thread.messages as msg, index (msg.id)}
				{#if msg.role === 'user'}
					<div class="flex justify-end">
						<div class="max-w-[85%] sm:max-w-[75%] border border-[var(--v)]/35 bg-[var(--v-soft)] px-4 py-3 space-y-1.5">
							<p class="text-sm text-[var(--ink)] whitespace-pre-wrap break-words m-0 leading-relaxed">
								{msg.content}
							</p>
							<div class="flex flex-wrap items-center justify-end gap-2 text-[10px] font-mono-meta text-[var(--mute)]">
								{#if formatSnapshotLabel(msg.checkpointSnapshot)}
									<span>@{formatSnapshotLabel(msg.checkpointSnapshot)}</span>
									<span aria-hidden="true">·</span>
								{/if}
								<time datetime={msg.createdAt}>{formatTime(msg.createdAt)}</time>
							</div>
						</div>
					</div>
				{:else}
					<article class="border border-[var(--line)] bg-[var(--bg)]/50 p-4 space-y-3">
						<div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)]/70">
							<div class="flex flex-wrap items-center gap-2">
								<span class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)]">
									Companion
								</span>
								{#if msg.model}
									<span class="font-mono-meta text-[10px] px-1.5 py-0.5 border border-[var(--line)] text-[var(--mute)]">
										{msg.model}
									</span>
								{/if}
								{#if msg.spoilerFlagged}
									<span class="font-mono-meta text-[10px] px-1.5 py-0.5 border border-amber-500/40 bg-amber-500/10 text-amber-500">
										Spoiler Guardrail
									</span>
								{/if}
								{#if msg.groundingStatus === 'grounded'}
									<span
										title="Curated reference excerpts were retrieved for context; individual generated claims are not independently verified."
										class="font-mono-meta text-[10px] px-1.5 py-0.5 border border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
									>
										Sources Retrieved
									</span>
								{:else if msg.groundingStatus}
									<span
										title="No curated reference excerpts matched; response relies on general model knowledge."
										class="font-mono-meta text-[10px] px-1.5 py-0.5 border border-[var(--line)] text-[var(--mute)]"
									>
										General Knowledge
									</span>
								{/if}
								{#if msg.incomplete}
									<span class="font-mono-meta text-[10px] px-1.5 py-0.5 border border-rose-500/40 bg-rose-500/10 text-rose-500">
										Interrupted
									</span>
								{/if}
							</div>

							<div class="flex items-center gap-1.5">
								<button
									type="button"
									onclick={() => copyResponse(msg.id, msg.content)}
									aria-label="Copy response"
									class="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono-meta border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
								>
									{#if copiedMessageId === msg.id}
										<Check class="w-3 h-3 text-emerald-500" />
										<span>Copied</span>
									{:else}
										<Copy class="w-3 h-3" />
										<span>Copy</span>
									{/if}
								</button>

								{#if index === thread.messages.length - 1 && canRetry}
									<button
										type="button"
										onclick={onRetry}
										aria-label="Retry response"
										class="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono-meta border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
									>
										<RotateCcw class="w-3 h-3" />
										<span>Retry</span>
									</button>
								{/if}
							</div>
						</div>

						<SafeMarkdown content={msg.content} />

						{#if (msg.citations?.length ?? 0) > 0}
							<div class="pt-2 border-t border-[var(--line)]/60 space-y-1.5">
								<p class="font-mono-meta text-[10px] uppercase tracking-wider text-[var(--mute)]">
									Retrieved Reference Sources
								</p>
								<div class="flex flex-wrap gap-1.5">
									{#each msg.citations ?? [] as cite (cite.chunk_id)}
										<div class="text-[11px] px-2 py-1 border border-[var(--line)] bg-[var(--panel)]/60 text-[var(--ink)]">
											<span class="font-medium">{cite.section_title || cite.title}</span>
											{#if cite.chapter_label}
												<span class="text-[var(--mute)]"> · {cite.chapter_label}</span>
											{/if}
											<span class="font-mono-meta text-[10px] text-[var(--mute)]">
												({cite.license} · {Math.round((cite.similarity ?? 0) * 100)}%)
											</span>
										</div>
									{/each}
								</div>
							</div>
						{:else if msg.groundingStatus && msg.groundingStatus !== 'grounded' && msg.groundingNote}
							<p class="pt-2 border-t border-[var(--line)]/60 text-[11px] text-[var(--mute)]">
								{msg.groundingNote}
							</p>
						{/if}
					</article>
				{/if}
			{/each}

			{#if isStreamingThisGame}
				<article
					aria-label="Companion generating response"
					class="border border-[var(--v)]/50 bg-[var(--bg)]/50 p-4 space-y-3"
				>
					<div class="flex items-center justify-between gap-2 pb-2 border-b border-[var(--line)]/70">
						<span class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)]">
							{isStrictMode ? 'Validating Spoiler Safety' : 'Streaming Response'}
						</span>
						<button
							type="button"
							onclick={onStop}
							class="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono-meta border border-[var(--line)] text-[var(--ink)] hover:border-rose-500 hover:text-rose-500 transition-colors cursor-pointer"
						>
							<Square class="w-3 h-3 fill-current" />
							<span>Stop</span>
						</button>
					</div>

					{#if isStrictMode}
						<!-- Strict mode: never render unvalidated partial content -->
						<div class="space-y-2 py-1">
							<p class="text-xs text-[var(--mute)] m-0">
								Buffering full response and checking against your checkpoint boundary before
								display...
							</p>
							<div class="h-1.5 w-full bg-[var(--line)]/50 overflow-hidden">
								<div class="h-full w-1/3 bg-[var(--v)] animate-pulse"></div>
							</div>
						</div>
					{:else if streamingContent}
						<SafeMarkdown content={streamingContent} />
					{:else}
						<p class="text-xs text-[var(--mute)] m-0 animate-pulse">
							Connecting to companion...
						</p>
					{/if}
				</article>
			{/if}
		{/if}
	</div>

	<!-- Companion Request Error Banner -->
	{#if companionError}
		<div
			role="alert"
			class="shrink-0 px-4 sm:px-5 py-3 border-t border-rose-500/35 bg-rose-500/10 flex flex-wrap items-center justify-between gap-3 text-xs"
		>
			<div class="flex items-start gap-2 text-[var(--ink)] min-w-0 flex-1">
				<AlertTriangle class="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
				<span class="break-words">{companionError}</span>
			</div>
			<div class="flex items-center gap-2 shrink-0">
				{#if canRetry}
					<button
						type="button"
						onclick={onRetry}
						class="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--line)] bg-[var(--surface)] font-mono-meta uppercase tracking-wider text-[11px] hover:border-[var(--v)] cursor-pointer"
					>
						<RotateCcw class="w-3 h-3" />
						<span>Retry</span>
					</button>
				{/if}
				<button
					type="button"
					onclick={onClearError}
					aria-label="Dismiss error"
					class="p-1 text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
				>
					<X class="w-3.5 h-3.5" />
				</button>
			</div>
		</div>
	{/if}

	<!-- Composer -->
	<form
		onsubmit={(e) => {
			e.preventDefault();
			handleSubmit();
		}}
		class="shrink-0 p-3 sm:p-4 border-t border-[var(--line)] bg-[var(--bg)]/60 space-y-2"
	>
		<label for="companion-composer" class="sr-only">
			Message the AI companion for {game.name}
		</label>

		<div class="flex items-end gap-2.5">
			<textarea
				id="companion-composer"
				name="companion-message"
				bind:value={draft}
				onkeydown={handleKeydown}
				rows={2}
				maxlength={2000}
				disabled={providerDisabled}
				placeholder={providerDisabled
					? 'Companion provider unavailable...'
					: `Ask about ${game.name} (Enter to send, Shift+Enter for new line)...`}
				class="flex-1 min-w-0 resize-none px-3.5 py-2.5 text-sm bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] placeholder:text-[var(--mute)] focus-visible:outline-2 focus-visible:outline-[var(--v)] disabled:opacity-50"
			></textarea>

			{#if isStreamingThisGame}
				<button
					type="button"
					onclick={onStop}
					aria-label="Stop generating"
					class="shrink-0 h-[42px] px-4 inline-flex items-center gap-2 border border-rose-500/60 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
				>
					<Square class="w-3.5 h-3.5 fill-current" />
					<span class="hidden sm:inline">Stop</span>
				</button>
			{:else}
				<button
					type="submit"
					disabled={!draft.trim() || providerDisabled}
					aria-label="Send message"
					class="shrink-0 h-[42px] px-4 inline-flex items-center gap-2 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
				>
					<Send class="w-3.5 h-3.5" />
					<span class="hidden sm:inline">Send</span>
				</button>
			{/if}
		</div>

		<div class="flex items-center justify-between gap-2 text-[11px] font-mono-meta text-[var(--mute)]">
			<span>
				{isStrictMode ? 'Strict mode: buffered spoiler check' : 'Standard mode: live streaming'}
			</span>
			{#if draft.length > 1600}
				<span class={draft.length >= 1950 ? 'text-amber-500' : ''}>
					{draft.length}/2000
				</span>
			{/if}
		</div>
	</form>
</section>
