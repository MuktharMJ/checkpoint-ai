<script>
	import { Plus, Trash2 } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';

	/**
	 * @type {{
	 *   game: import('#lib/api.js').GameSummary & { summary?: string | null },
	 *   compact?: boolean
	 * }}
	 */
	let { game, compact = false } = $props();

	const entry = $derived(libraryStore.getGame(game.id));
	const selectId = $derived(`status-select-${compact ? 'card' : 'detail'}-${game.id}`);

	let pendingCascadeCount = $state(0);
	/** @type {string | null} */
	let actionError = $state(null);

	$effect(() => {
		// Reset confirmation state when switching games
		game.id;
		pendingCascadeCount = 0;
		actionError = null;
	});

	/**
	 * @param {Event} event
	 */
	function handleStatusChange(event) {
		const target = /** @type {HTMLSelectElement} */ (event.currentTarget);
		const nextStatus = /** @type {import('#lib/stores/storageAdapter.js').GameStatus} */ (
			target.value
		);
		if (entry) {
			libraryStore.updateStatus(game.id, nextStatus);
		}
	}

	/**
	 * @param {boolean} [confirmCascade]
	 */
	async function handleRemove(confirmCascade = false) {
		actionError = null;
		const res = await libraryStore.removeGame(game.id, { confirmCascade });
		if (!res.ok && res.requiresConfirmation) {
			pendingCascadeCount = res.checkpointCount;
			return;
		}
		if (!res.ok && res.error) {
			actionError = res.error;
			return;
		}
		pendingCascadeCount = 0;
	}
</script>

{#if entry}
	<div class="space-y-2">
		{#if pendingCascadeCount > 0}
			<div class="p-2.5 border border-rose-500/40 bg-rose-500/10 space-y-2">
				<p class="text-[11px] text-[var(--ink)] leading-snug">
					Remove <strong>{game.name}</strong> and its {pendingCascadeCount}
					{pendingCascadeCount === 1 ? 'checkpoint' : 'checkpoints'}?
				</p>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => handleRemove(true)}
						class="px-2.5 py-1 text-[10px] font-mono-meta uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/50 hover:bg-rose-500/30 cursor-pointer"
					>
						Confirm delete
					</button>
					<button
						type="button"
						onclick={() => (pendingCascadeCount = 0)}
						class="px-2.5 py-1 text-[10px] font-mono-meta uppercase tracking-wider text-[var(--mute)] border border-[var(--line)] hover:text-[var(--ink)] cursor-pointer"
					>
						Cancel
					</button>
				</div>
			</div>
		{:else}
			<div class="flex flex-wrap items-center gap-2">
				<label for={selectId} class="sr-only">Game status for {game.name}</label>
				<select
					id={selectId}
					name="status"
					value={entry.status}
					onchange={handleStatusChange}
					class="px-2.5 py-1.5 bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--v)] focus:outline-none text-xs font-mono-meta uppercase tracking-wider text-[var(--ink)] cursor-pointer {compact
						? 'flex-1 min-w-0'
						: ''}"
				>
					<option value="playing">Playing</option>
					<option value="completed">Completed</option>
					<option value="backlog">Backlog</option>
					<option value="dropped">Dropped</option>
				</select>

				<button
					type="button"
					onclick={() => handleRemove(false)}
					aria-label={`Remove ${game.name} from library`}
					title="Remove from library"
					class="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[var(--line)] text-xs font-mono-meta uppercase tracking-wider text-[var(--mute)] hover:text-rose-400 hover:border-rose-500/40 transition-colors cursor-pointer"
				>
					<Trash2 class="w-3.5 h-3.5" />
					{#if !compact}
						<span>Remove</span>
					{/if}
				</button>
			</div>
		{/if}

		{#if actionError}
			<p role="alert" class="text-[11px] text-rose-400">{actionError}</p>
		{/if}
	</div>
{:else}
	<div class="flex flex-wrap items-center gap-2">
		<button
			type="button"
			onclick={() => libraryStore.addGame(game, 'playing')}
			class="inline-flex items-center gap-1.5 px-3 py-2 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
		>
			<Plus class="w-3.5 h-3.5" />
			<span>Add as Playing</span>
		</button>

		<button
			type="button"
			onclick={() => libraryStore.addGame(game, 'backlog')}
			class="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--line)] text-[var(--ink)] hover:border-[var(--v)] text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
		>
			<span>Add to Backlog</span>
		</button>
	</div>
{/if}
