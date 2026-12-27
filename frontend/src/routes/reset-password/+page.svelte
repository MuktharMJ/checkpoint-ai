<script>
	import { enhance } from '$app/forms';
	import { AlertTriangle } from '@lucide/svelte';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';

	/** @type {{ form: any }} */
	let { form } = $props();

	let loading = $state(false);
</script>

<svelte:head>
	<title>Set new password — Checkpoint AI</title>
</svelte:head>

<AuthShell
	title="Set new password"
	subtitle="Choose a strong password for your Checkpoint AI account."
>
	{#if form?.error}
		<div
			role="alert"
			class="flex items-start gap-2.5 p-3 border border-rose-500/40 bg-rose-500/10 text-xs text-[var(--ink)]"
		>
			<AlertTriangle class="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
			<span>{form.error}</span>
		</div>
	{/if}

	<form
		method="POST"
		{@attach (formEl) =>
			enhance(formEl, () => {
				loading = true;
				return async ({ update }) => {
					loading = false;
					await update();
				};
			}).destroy}
		class="space-y-4"
	>
		<div class="space-y-1.5">
			<label
				for="reset-password"
				class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
			>
				New Password
			</label>
			<input
				id="reset-password"
				name="password"
				type="password"
				autocomplete="new-password"
				minlength={8}
				required
				class="w-full h-10 px-3 text-sm bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)]"
			/>
			<p class="text-[11px] text-[var(--mute)] m-0">Minimum 8 characters.</p>
		</div>

		<div class="space-y-1.5">
			<label
				for="reset-confirm"
				class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
			>
				Confirm Password
			</label>
			<input
				id="reset-confirm"
				name="confirmPassword"
				type="password"
				autocomplete="new-password"
				minlength={8}
				required
				class="w-full h-10 px-3 text-sm bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)]"
			/>
		</div>

		<button
			type="submit"
			disabled={loading}
			class="w-full h-11 px-4 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
		>
			{loading ? 'Updating password...' : 'Update password'}
		</button>
	</form>
</AuthShell>
