<script>
	import LandingNav from '#lib/components/landing/LandingNav.svelte';
	import MarqueeHero from '#lib/components/landing/MarqueeHero.svelte';
	import LandingCoverShowcase from '#lib/components/landing/LandingCoverShowcase.svelte';
	import InteractiveShowcase from '#lib/components/landing/InteractiveShowcase.svelte';
	import LandingDashboardPreview from '#lib/components/landing/LandingDashboardPreview.svelte';
	import LandingSpoilerCompanion from '#lib/components/landing/LandingSpoilerCompanion.svelte';
	import LandingFooter from '#lib/components/landing/LandingFooter.svelte';
	import { LibraryBig, Bookmark, ShieldCheck } from '@lucide/svelte';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	const features = [
		{
			icon: LibraryBig,
			title: 'One library',
			description:
				'Keep your backlog, current games and finished titles together, from PC to console.'
		},
		{
			icon: Bookmark,
			title: 'Personal checkpoints',
			description: 'Log a chapter, a quest or a quick note. Your timeline syncs across devices.'
		},
		{
			icon: ShieldCheck,
			title: 'Spoiler-aware hints',
			description: 'Ask for a nudge or a walkthrough. Your companion uses your latest checkpoint.'
		}
	];
</script>

<div class="overflow-clip">
	<LandingNav />
	<main>
		<MarqueeHero />
		<section class="wrap features" id="features" aria-label="Features">
			{#each features as item, i}
				<div class="cp-stagger-in" style:--stagger={i + 2}>
					<item.icon size={26} strokeWidth={1.65} />
					<div>
						<h2>{item.title}</h2>
						<p>{item.description}</p>
					</div>
				</div>
			{/each}
		</section>
		<LandingCoverShowcase games={data.showcaseGames} liveSource={data.showcaseLive} />
		<InteractiveShowcase />
		<LandingDashboardPreview games={data.showcaseGames} />
		<LandingSpoilerCompanion />
	</main>
	<LandingFooter />
</div>

<style>
	.features {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		padding: clamp(32px, 3.5vw, 60px) 0 clamp(52px, 6vw, 100px);
		gap: 5vw;
		border-top: 1px solid var(--line);
	}
	.features > div {
		display: flex;
		gap: 1.1rem;
	}
	.features :global(svg) {
		flex: none;
	}
	h2 {
		font-size: clamp(1.1rem, 1.45vw, 1.35rem);
		letter-spacing: -0.035em;
		line-height: 1.35;
		margin-bottom: 0.55rem;
	}
	p {
		color: var(--mute);
		font-size: 0.95rem;
		max-width: 35ch;
	}
	@media (max-width: 860px) {
		.features {
			grid-template-columns: 1fr;
			gap: 2rem;
		}
		.features > div {
			gap: 1.4rem;
		}
		p {
			max-width: 58ch;
		}
	}
</style>
