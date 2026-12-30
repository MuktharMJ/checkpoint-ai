<script>
	/** @type {{status:import('#lib/stores/storageAdapter.js').GameStatus}} */
	let { status } = $props();
</script>

<span class={status}>{status}</span>

<style>
	span {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		text-transform: capitalize;
		color: var(--mute);
		font-size: 0.82rem;
		font-weight: 520;
	}
	span:before {
		content: '';
		width: 7px;
		aspect-ratio: 1;
		background: var(--field);
		border-radius: 50%;
	}
	.playing:before {
		background: var(--signal);
	}
	.completed:before {
		background: var(--success);
	}
	.dropped:before {
		background: var(--danger);
	}
</style>
