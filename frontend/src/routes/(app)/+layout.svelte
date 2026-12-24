<script>
	import AppShell from '#lib/components/app/AppShell.svelte';

	/** @type {{ children: import('svelte').Snippet }} */
	let { children } = $props();
</script>

<AppShell>
	{@render children()}
</AppShell>
