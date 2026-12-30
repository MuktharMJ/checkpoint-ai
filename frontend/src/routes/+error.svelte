<script>
	import { page } from '$app/state';
	import Brand from '#lib/components/Brand.svelte';
</script>

<svelte:head><title>{page.status} — Checkpoint AI</title></svelte:head>
<main class="wrap min-h-svh grid content-center justify-items-start gap-6">
	<a href="/"><Brand /></a>
	<span class="eyebrow">Error {page.status}</span>
	<h1 class="page-heading">{page.status === 404 ? 'Page not found' : 'Something went wrong'}</h1>
	<p class="text-[var(--mute)]">
		{page.status === 404 ? 'This link may have changed.' : 'Please try again in a moment.'}
	</p>
	<a href={page.data.user ? '/dashboard' : '/'} class="button">
		{page.data.user ? 'Back to dashboard' : 'Back home'}
	</a>
</main>
