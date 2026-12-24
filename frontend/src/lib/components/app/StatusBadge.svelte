<script>
	/**
	 * @type {{
	 *   status: import('#lib/stores/storageAdapter.js').GameStatus
	 * }}
	 */
	let { status } = $props();

	const META = {
		playing: {
			label: 'Playing',
			classes: 'bg-[var(--v-soft)] text-[var(--v)] border-[var(--v-ring)]'
		},
		completed: {
			label: 'Completed',
			classes: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
		},
		backlog: {
			label: 'Backlog',
			classes: 'bg-[var(--surface-elevated)] text-[var(--mute)] border-[var(--line)]'
		},
		dropped: {
			label: 'Dropped',
			classes: 'bg-rose-500/10 text-rose-400 border-rose-500/30'
		}
	};

	const info = $derived(META[status] ?? META.backlog);
</script>

<span
	class="inline-flex items-center font-mono-meta text-[10px] uppercase tracking-wider px-2 py-0.5 border {info.classes}"
>
	{info.label}
</span>
