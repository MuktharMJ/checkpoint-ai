<script>
	import { enhance } from '$app/forms';
	import { AlertTriangle } from '@lucide/svelte';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import GoogleSignInButton from '#lib/components/auth/GoogleSignInButton.svelte';

	/** @type {{ data: any, form: any }} */
	let { data, form } = $props();

	let oauthLoading = $state(false);
	let formLoading = $state(false);
	/** @type {string | null} */
	let oauthError = $state(null);

	const activeError = $derived(oauthError || form?.error || data.callbackError);

	async function handleGoogleLogin() {
		if (!data.supabase) {
			oauthError = 'Authentication is not configured in this environment.';
			return;
		}
		oauthError = null;
		oauthLoading = true;

		const callbackUrl = new URL('/auth/callback', window.location.origin);
		callbackUrl.searchParams.set('next', data.redirectTo || '/dashboard');

		const { error } = await data.supabase.auth.signInWithOAuth({
			provider: 'google',
			options: {
				redirectTo: callbackUrl.toString()
			}
		});

		if (error) {
			oauthError = 'Unable to start Google sign-in. Please try again.';
			oauthLoading = false;
		}
	}
</script>

<svelte:head>
	<title>Sign in — Checkpoint AI</title>
</svelte:head>

<AuthShell title="Sign in" subtitle="Access your game library, checkpoints, and spoiler-aware companion.">
	{#if activeError}
		<div
			role="alert"
			class="flex items-start gap-2.5 p-3 border border-rose-500/40 bg-rose-500/10 text-xs text-[var(--ink)]"
		>
			<AlertTriangle class="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
			<span>{activeError}</span>
		</div>
	{/if}

	<GoogleSignInButton
		loading={oauthLoading}
		disabled={formLoading}
		onclick={handleGoogleLogin}
	/>

	<div class="relative flex items-center gap-3">
		<div class="flex-1 h-px bg-[var(--line)]"></div>
		<span class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
			or email
		</span>
		<div class="flex-1 h-px bg-[var(--line)]"></div>
	</div>

	<form
		method="POST"
		{@attach (formEl) =>
			enhance(formEl, () => {
				formLoading = true;
				oauthError = null;
				return async ({ update }) => {
					formLoading = false;
					await update();
				};
			}).destroy}
		class="space-y-4"
	>
		<input type="hidden" name="redirectTo" value={data.redirectTo} />

		<div class="space-y-1.5">
			<label
				for="login-email"
				class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
			>
				Email
			</label>
			<input
				id="login-email"
				name="email"
				type="email"
				autocomplete="email"
				required
				value={form?.email ?? ''}
				class="w-full h-10 px-3 text-sm bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)]"
			/>
		</div>

		<div class="space-y-1.5">
			<div class="flex items-center justify-between gap-2">
				<label
					for="login-password"
					class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
				>
					Password
				</label>
				<a href="/forgot-password" class="text-xs text-[var(--v)] hover:underline no-underline">
					Forgot password?
				</a>
			</div>
			<input
				id="login-password"
				name="password"
				type="password"
				autocomplete="current-password"
				required
				class="w-full h-10 px-3 text-sm bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)]"
			/>
		</div>

		<button
			type="submit"
			disabled={formLoading || oauthLoading}
			class="w-full h-11 px-4 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
		>
			{formLoading ? 'Signing in...' : 'Sign in'}
		</button>
	</form>

	<p class="text-xs text-center text-[var(--mute)] m-0 pt-1">
		New to Checkpoint AI?
		<a href="/register" class="text-[var(--v)] font-medium hover:underline no-underline">
			Create an account
		</a>
	</p>
</AuthShell>
