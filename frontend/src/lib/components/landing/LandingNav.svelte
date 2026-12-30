<script>
	import { page } from '$app/state';
	import { Menu, X, ArrowUpRight } from '@lucide/svelte';
	import Brand from '../Brand.svelte';
	import ThemeToggle from '../ThemeToggle.svelte';
	let open = $state(false);
	let toggle = $state(/** @type {HTMLButtonElement | undefined} */ (undefined));
</script>

<svelte:window
	onkeydown={(event) => {
		if (open && event.key === 'Escape') {
			open = false;
			toggle?.focus();
		}
	}}
/>
<header class="wrap">
	<a href="/" aria-label="Checkpoint AI home"><Brand /></a>
	<div class="actions">
		<ThemeToggle />
		{#if !page.data.user}<a class="login" href="/login">Sign in</a>{/if}
		<a class="button" href={page.data.user ? '/dashboard' : '/register'}>
			{page.data.user ? 'Dashboard' : 'Get started'}<ArrowUpRight size={16} />
		</a>
		<button
			class="menu icon-button"
			bind:this={toggle}
			aria-label={open ? 'Close menu' : 'Open menu'}
			aria-controls="landing-links"
			aria-expanded={open}
			onclick={() => (open = !open)}
		>
			{#if open}<X size={19} />{:else}<Menu size={19} />{/if}
		</button>
	</div>
	<nav id="landing-links" aria-label="Main" class={{ open }}>
		<a href="#showcase" onclick={() => (open = false)}>Catalog</a>
		<a href="#demo" onclick={() => (open = false)}>Checkpoints</a>
		<a href="#spoiler-shield" onclick={() => (open = false)}>Spoiler shield</a>
		<a href="#faq" onclick={() => (open = false)}>FAQ</a>
		{#if !page.data.user}<a class="small" href="/register">Get started</a>{/if}
	</nav>
</header>

<style>
	header,
	nav,
	.actions {
		display: flex;
		align-items: center;
	}
	header {
		height: 92px;
		justify-content: space-between;
		position: relative;
		z-index: 3;
		font-size: 0.89rem;
		font-weight: 510;
	}
	nav {
		gap: clamp(21px, 2.5vw, 42px);
		position: absolute;
		left: 48%;
		transform: translateX(-50%);
	}
	.actions {
		gap: 1.55rem;
	}
	header :global(.icon-button) {
		border: 0;
	}
	nav a:hover,
	.login:hover {
		color: var(--v);
	}
	.small,
	.menu {
		display: none;
	}
	@media (max-width: 940px) {
		header {
			height: 74px;
		}
		.menu,
		.small {
			display: inline-flex;
		}
		.actions {
			gap: 12px;
		}
		.actions .button {
			display: none;
		}
		nav {
			display: none;
			transform: none;
			top: 95%;
			inset-inline: 0;
			background: var(--glass-bg-strong);
			backdrop-filter: blur(24px);
			border-radius: 12px;
			box-shadow: 0 14px 40px #0002;
			padding: 12px;
		}
		nav.open {
			display: grid;
			gap: 0;
		}
		nav a {
			padding: 13px;
		}
	}
	@media (max-width: 430px) {
		.actions {
			gap: 4px;
		}
		header :global(.icon-button) {
			width: 36px;
		}
	}
</style>
