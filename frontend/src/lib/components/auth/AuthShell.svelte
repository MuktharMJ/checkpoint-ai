<script>
	import Brand from '../Brand.svelte';
	import ThemeToggle from '../ThemeToggle.svelte';
	import controller from '#lib/assets/controller.webp';
	/** @type {{title:string,subtitle:string,children:import('svelte').Snippet}} */
	let { title, subtitle, children } = $props();
</script>

<div class="app-shell-theme account">
	<header class="wrap"><a href="/"><Brand /></a><ThemeToggle /></header>
	<main class="wrap">
		<section aria-labelledby="auth-heading" class="space-y-6 cp-stagger-in">
			<div class="space-y-3">
				<h1 id="auth-heading" class="page-heading">{title}</h1>
				<p>{subtitle}</p>
			</div>
			{@render children()}
		</section>
		<div class="studio" aria-hidden="true"><img src={controller} alt="" /></div>
	</main>
</div>

<style>
	.account {
		min-height: 100svh;
		display: flex;
		flex-direction: column;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 84px;
	}
	main {
		flex: 1;
		display: grid;
		grid-template-columns: 1fr 1fr;
		align-items: center;
		gap: 6vw;
		padding-block: 36px 8vh;
	}
	section {
		width: min(100%, 404px);
		margin: auto;
	}
	p {
		color: var(--mute);
		font-size: 0.96rem;
	}
	section :global(label) {
		font-weight: 550;
		font-size: 0.855rem;
		color: var(--ink);
	}
	section :global(button),
	section :global(input:not([type='hidden'])) {
		height: 48px;
	}
	section :global(a) {
		font-weight: 540;
		font-size: 0.85rem;
	}
	.studio {
		align-self: stretch;
		display: grid;
		place-items: center;
		overflow: hidden;
		position: relative;
		background: light-dark(#e9e8e3, #252629);
		border-radius: 14px;
		max-height: 900px;
	}
	.studio::before {
		content: '';
		position: absolute;
		width: 72%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: var(--signal);
	}
	img {
		width: 90%;
		position: relative;
		filter: drop-shadow(0 34px 24px #0004);
		transform: rotate(6deg);
	}
	@media (max-width: 850px) {
		.studio {
			display: none;
		}
		main {
			display: flex;
		}
		header {
			height: 70px;
		}
	}
</style>
