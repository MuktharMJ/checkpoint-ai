<script>
	import AppShell from '#lib/components/app/AppShell.svelte';

	/** @type {{ data: any, children: import('svelte').Snippet }} */
	let { data, children } = $props();
</script>

<AppShell user={data.user} profile={data.profile} supabase={data.supabase}>
	{@render children()}
</AppShell>
