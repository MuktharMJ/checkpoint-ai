<script>
	import { onMount } from 'svelte';
	import { fetchHealth, getApiBaseUrl } from '#lib/api.js';

	/** @type {'checking' | 'online' | 'offline'} */
	let status = $state('checking');
	/** @type {{ status: string, service: string, environment: string } | null} */
	let health = $state(null);
	/** @type {string | null} */
	let errorMessage = $state(null);

	const apiBaseUrl = getApiBaseUrl();

	async function checkBackend() {
		status = 'checking';
		errorMessage = null;

		try {
			health = await fetchHealth();
			status = 'online';
		} catch (error) {
			health = null;
			status = 'offline';
			errorMessage = error instanceof Error ? error.message : 'Unable to reach backend';
		}
	}

	onMount(() => {
		checkBackend();
	});
</script>

<svelte:head>
	<title>Checkpoint AI — Never lose your place.</title>
</svelte:head>

<main class="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
	<section class="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
		<div class="space-y-2">
			<p class="text-xs font-semibold uppercase tracking-widest text-indigo-400">Sprint 01</p>
			<h1 class="text-3xl font-bold tracking-tight text-white">Checkpoint AI</h1>
			<p class="text-slate-400">Never lose your place.</p>
		</div>

		<div class="mt-8 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
			<div class="flex items-center justify-between gap-4">
				<div>
					<h2 class="text-sm font-medium text-slate-200">Backend Connection</h2>
					<p class="text-xs text-slate-400 mt-0.5">{apiBaseUrl}/health</p>
				</div>

				<div class="flex items-center gap-3">
					{#if status === 'checking'}
						<span class="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300 ring-1 ring-amber-500/30">
							Checking…
						</span>
					{:else if status === 'online'}
						<span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
							Connected
						</span>
					{:else}
						<span class="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-300 ring-1 ring-rose-500/30">
							Offline
						</span>
					{/if}

					<button
						type="button"
						onclick={checkBackend}
						class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition cursor-pointer"
					>
						Retry
					</button>
				</div>
			</div>

			{#if health}
				<dl class="mt-4 grid grid-cols-3 gap-3 border-t border-slate-800 pt-4 text-xs">
					<div>
						<dt class="text-slate-500">Status</dt>
						<dd class="font-mono text-slate-200 mt-0.5">{health.status}</dd>
					</div>
					<div>
						<dt class="text-slate-500">Service</dt>
						<dd class="font-mono text-slate-200 mt-0.5">{health.service}</dd>
					</div>
					<div>
						<dt class="text-slate-500">Environment</dt>
						<dd class="font-mono text-slate-200 mt-0.5">{health.environment}</dd>
					</div>
				</dl>
			{:else if errorMessage}
				<p class="mt-4 border-t border-slate-800 pt-3 text-xs text-rose-300">{errorMessage}</p>
			{/if}
		</div>
	</section>
</main>
