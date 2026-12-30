<script>
	import { Plus, Bookmark } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import GameCover from '../app/GameCover.svelte';
	import StatusBadge from '../app/StatusBadge.svelte';
	import LibraryActions from '../app/LibraryActions.svelte';
	/** @type {{game:import('#lib/api.js').GameSummary,selected?:boolean,mode?:'search'|'library'|'recent',onSelect:(game:import('#lib/api.js').GameSummary)=>void}} */
	let { game, selected = false, mode = 'search', onSelect } = $props();
	const entry = $derived(libraryStore.getGame(game.id));
	const checkpoint = $derived(mode === 'search' ? null : libraryStore.getLatestCheckpoint(game.id));
	const details = $derived(
		[game.release_year, ...game.genres.slice(0, 2)].filter(Boolean).join(' · ')
	);
</script>

<article>
	<button class="group tile" type="button" onclick={() => onSelect(game)} aria-expanded={selected}>
		<GameCover {game} />
		<strong>{game.name}</strong>
		{#if details}<span>{details}</span>{/if}
		{#if mode === 'search' && game.platforms.length}<span>
				{game.platforms.map((p) => p.abbreviation || p.name).join(' / ')}
			</span>{/if}
		{#if checkpoint}<span>
				<Bookmark size={13} />{checkpoint.chapter ||
					checkpoint.mission ||
					checkpoint.location ||
					checkpoint.note}
			</span>{/if}
	</button>
	{#if mode === 'library'}
		<LibraryActions {game} compact />
	{:else if entry}
		<StatusBadge status={entry.status} />
	{:else if mode === 'search'}
		<button
			class="add"
			onclick={() => libraryStore.addGame(game, 'backlog')}
			aria-label={'Add ' + game.name + ' to library'}
		>
			<Plus size={15} />Add to library
		</button>
	{/if}
</article>

<style>
	article {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
		align-items: stretch;
	}
	.tile {
		text-align: left;
		display: flex;
		flex-direction: column;
		gap: 4px;
		flex: 1;
		min-width: 0;
	}
	strong {
		margin-top: 11px;
		line-height: 1.25;
		letter-spacing: -0.025em;
		font-weight: 620;
		overflow-wrap: anywhere;
	}
	.tile:hover strong,
	.add:hover {
		color: var(--v);
	}
	span {
		width: 100%;
		white-space: nowrap;
		text-overflow: ellipsis;
		overflow: hidden;
		color: var(--mute);
		font-size: 0.825rem;
	}
	span :global(svg) {
		display: inline;
		color: var(--v);
		margin-right: 5px;
	}
	.add {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 9px;
		font-size: 0.85rem;
		font-weight: 530;
		border-radius: 7px;
		background: var(--surface-elevated);
	}
</style>
