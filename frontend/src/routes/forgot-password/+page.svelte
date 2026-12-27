<script>
	import { enhance } from '$app/forms';
	import { AlertTriangle, CheckCircle2 } from '@lucide/svelte';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';

	/** @type {{ form: any }} */
	let { form } = $props();

	let loading = $state(false);
</script>

<svelte:head>
	<title>Reset password — Checkpoint AI</title>
</svelte:head>

<AuthShell
	title="Forgot password"
	subtitle="Enter your email address and we will send a password recovery link if an account exists."
>
	{#if form?.submitted}
		<div
			role="status"
			class="flex items-start gap-2.5 p-4 border border-emerald-500/40 bg-emerald-500/10 text-xs sm:text-sm text-[var(--ink)] leading-relaxed"
		>
			<CheckCircle2 class="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
			<p class="m-0">
				If an account exists for <span class="font-medium">{form.email}</span>, a password reset
				link has been sent.
			</p>
		</div>

		<p class="text-xs text-center text-[var(--mute)] m-0">
			<a href="/login" class="text-[var(--v)] font-medium hover:underline no-underline">
				Return to sign in
			</a>
		</p>
	{:else}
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
					for="forgot-email"
					class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
				>
					Email
				</label>
				<input
					id="forgot-email"
					name="email"
					type="email"
					autocomplete="email"
					required
					value={form?.email ?? ''}
					class="w-full h-10 px-3 text-sm bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)]"
				/>
			</div>

			<button
				type="submit"
				disabled={loading}
				class="w-full h-11 px-4 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
			>
				{loading ? 'Sending link...' : 'Send recovery link'}
			</button>
		</form>

		<p class="text-xs text-center text-[var(--mute)] m-0 pt-1">
			Remembered your password?
			<a href="/login" class="text-[var(--v)] font-medium hover:underline no-underline">Sign in</a>
		</p>
	{/if}
</AuthShell>
