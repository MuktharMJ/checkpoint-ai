<script>
	import { enhance } from '$app/forms';
	import { AlertTriangle, CheckCircle2 } from '@lucide/svelte';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import GoogleSignInButton from '#lib/components/auth/GoogleSignInButton.svelte';

	/** @type {{ data: any, form: any }} */
	let { data, form } = $props();

	let oauthLoading = $state(false);
	let formLoading = $state(false);
	/** @type {string | null} */
	let oauthError = $state(null);

	const activeError = $derived(oauthError || form?.error);

	async function handleGoogleRegister() {
		if (!data.supabase) {
			oauthError = 'Authentication is not configured in this environment.';
			return;
		}
		oauthError = null;
		oauthLoading = true;

		const callbackUrl = new URL('/auth/callback', window.location.origin);
		callbackUrl.searchParams.set('next', '/dashboard');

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
	<title>Create account — Checkpoint AI</title>
</svelte:head>

<AuthShell
	title="Create account"
	subtitle="Save your personal library, checkpoints, and companion history."
>
	{#if form?.success}
		<div
			role="status"
			class="flex items-start gap-2.5 p-4 border border-emerald-500/40 bg-emerald-500/10 text-xs sm:text-sm text-[var(--ink)] leading-relaxed"
		>
			<CheckCircle2 class="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
			<div class="space-y-1">
				<p class="font-semibold m-0">Check your inbox</p>
				<p class="text-[var(--mute)] m-0">
					We sent a verification link to <span class="text-[var(--ink)]">{form.email}</span>. Open
					the link to finish activating your account.
				</p>
			</div>
		</div>

		<p class="text-xs text-center text-[var(--mute)] m-0">
			Already verified?
			<a href="/login" class="text-[var(--v)] font-medium hover:underline no-underline">Sign in</a>
		</p>
	{:else}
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
			label="Continue with Google"
			onclick={handleGoogleRegister}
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
			<div class="space-y-1.5">
				<label
					for="register-email"
					class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
				>
					Email
				</label>
				<input
					id="register-email"
					name="email"
					type="email"
					autocomplete="email"
					required
					value={form?.email ?? ''}
					class="w-full h-10 px-3 text-sm bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)]"
				/>
			</div>

			<div class="space-y-1.5">
				<label
					for="register-password"
					class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
				>
					Password
				</label>
				<input
					id="register-password"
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
					for="register-confirm"
					class="block font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
				>
					Confirm Password
				</label>
				<input
					id="register-confirm"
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
				disabled={formLoading || oauthLoading}
				class="w-full h-11 px-4 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
			>
				{formLoading ? 'Creating account...' : 'Create account'}
			</button>
		</form>

		<p class="text-xs text-center text-[var(--mute)] m-0 pt-1">
			Already have an account?
			<a href="/login" class="text-[var(--v)] font-medium hover:underline no-underline">Sign in</a>
		</p>
	{/if}
</AuthShell>
