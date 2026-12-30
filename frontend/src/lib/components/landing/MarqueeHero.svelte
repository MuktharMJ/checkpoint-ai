<script>
	import { page } from '$app/state';
	import { ArrowRight, ArrowDown } from '@lucide/svelte';
	import controller from '#lib/assets/controller.webp';
	/** @param {PointerEvent} event */
	function tilt(event) {
		if (event.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches)
			return;
		const stage = /** @type {HTMLElement} */ (event.currentTarget);
		const rect = stage.getBoundingClientRect();
		stage.style.setProperty('--x', String((event.clientX - rect.left) / rect.width - 0.5));
		stage.style.setProperty('--y', String((event.clientY - rect.top) / rect.height - 0.5));
	}
</script>

<svelte:head><link rel="preload" as="image" href={controller} /></svelte:head>
<section
	class="hero wrap"
	aria-labelledby="headline"
	onpointermove={tilt}
	onpointerleave={(e) => e.currentTarget.removeAttribute('style')}
>
	<div class="copy">
		<h1 id="headline">Never lose<br />your place<span>.</span></h1>
		<p>
			Track your games, save where you left off, and get spoiler-aware AI hints across every
			platform.
		</p>
		<div class="links">
			<a class="button" href={page.data.user ? '/dashboard' : '/register'}>
				{page.data.user ? 'Open dashboard' : 'Start tracking'}<ArrowRight size={19} />
			</a>
			<a class="more" href="#features">How it works <ArrowDown size={17} /></a>
		</div>
	</div>
	<div class="stage" aria-hidden="true">
		<div class="orbit"><i></i><i></i><i></i></div>
		<div class="object"><img src={controller} alt="" draggable="false" fetchpriority="high" /></div>
	</div>
</section>

<style>
	.hero {
		display: grid;
		grid-template-columns: 46% 54%;
		align-items: center;
		min-height: clamp(570px, calc(100svh - 254px), 860px);
		padding-block: clamp(3rem, 4.5vw, 5rem) clamp(4rem, 6vw, 7rem);
	}
	.copy {
		z-index: 1;
	}
	h1 {
		font-size: clamp(4.1rem, 7.65vw, 8rem);
		font-weight: 590;
		letter-spacing: -0.065em;
		word-spacing: 0.035em;
		line-height: 0.955;
		margin-left: -0.052em;
	}
	h1 span {
		color: var(--signal);
	}
	p {
		max-width: 25em;
		width: 92%;
		margin-block: clamp(24px, 2.35vw, 38px) clamp(28px, 2.9vw, 46px);
		font-size: clamp(1rem, 1.45vw, 1.32rem);
		line-height: 1.55;
		color: var(--mute);
		letter-spacing: -0.025em;
	}
	.links,
	.more {
		display: flex;
		align-items: center;
		gap: 2rem;
		font-size: 0.96rem;
		font-weight: 540;
	}
	.links .button {
		min-height: 54px;
		font-size: 1rem;
		padding-inline: 1.45rem;
		gap: 1.6rem;
		border-radius: 10px;
	}
	.more {
		gap: 9px;
	}
	.more:hover {
		color: var(--v);
	}
	.stage {
		position: relative;
		isolation: isolate;
		aspect-ratio: 1.31;
		display: grid;
		place-items: center;
		perspective: 1100px;
	}
	.stage::before,
	.stage::after {
		position: absolute;
		content: '';
		z-index: -1;
		pointer-events: none;
	}
	.stage::before {
		inset: -24%;
		background: radial-gradient(ellipse, light-dark(#e2e0da, #444649) 0%, transparent 67%);
	}
	.stage::after {
		bottom: 1%;
		left: 11%;
		width: 74%;
		height: 9%;
		border-radius: 50%;
		background: #0b0b0b57;
		filter: blur(clamp(12px, 1.5vw, 27px));
		transform: rotate(-7deg);
	}
	.object {
		width: 94%;
		transform: rotateX(calc(-10deg * var(--y, 0))) rotateY(calc(14deg * var(--x, 0)))
			translate3d(calc(14px * var(--x, 0)), calc(12px * var(--y, 0)), 0);
		transition: transform 0.8s var(--ease);
	}
	img {
		width: 100%;
		filter: drop-shadow(0 22px 18px #0002);
		user-select: none;
	}
	.orbit {
		position: absolute;
		width: 112%;
		height: 69%;
		border: 1px solid color-mix(in srgb, var(--mute) 33%, transparent);
		border-radius: 50%;
		rotate: -22deg;
		z-index: -1;
	}
	i {
		position: absolute;
		width: 10px;
		aspect-ratio: 1;
		background: var(--signal);
		border-radius: 50%;
		left: 50%;
		top: 0;
		transform: translate(-50%, -50%);
		box-shadow: 0 0 0 5px var(--bg);
	}
	i:nth-child(2) {
		top: 100%;
	}
	i:nth-child(3) {
		top: 50%;
		left: 100%;
		width: 7px;
		background: var(--mute);
	}
	@media (prefers-reduced-motion: no-preference) {
		.copy {
			animation: rise 0.68s var(--ease);
		}
		.object {
			animation: arrive 1s var(--ease);
		}
		@keyframes arrive {
			from {
				opacity: 0;
				transform: translateY(24px) rotate(5deg);
			}
		}
		@supports (animation-timeline: scroll()) {
			img {
				animation: drift linear both;
				animation-timeline: scroll(root);
				animation-range: 0 85vh;
			}
			@keyframes drift {
				to {
					transform: translateY(11%) rotate(-8deg) scale(0.94);
				}
			}
		}
	}
	@media (max-width: 900px) {
		.links {
			gap: 1.25rem;
		}
		.links .button {
			padding-inline: 1rem;
			gap: 10px;
		}
		h1 {
			font-size: 8vw;
		}
		.hero {
			min-height: 510px;
		}
	}
	@media (max-width: 760px) {
		.hero {
			grid-template-columns: 1fr;
			text-align: center;
			padding-block: clamp(32px, 6vh, 65px) 48px;
			gap: 42px;
		}
		h1 {
			font-size: clamp(3.55rem, 14.8vw, 5.6rem);
		}
		p {
			margin: 21px auto 25px;
			width: 100%;
			max-width: 23em;
		}
		.links {
			justify-content: center;
			font-size: 0.875rem;
		}
		.links .button {
			font-size: 0.89rem;
			min-height: 48px;
		}
		.stage {
			width: min(92%, 430px);
			margin: auto;
		}
		.stage::after {
			bottom: -1%;
		}
	}
	@media (max-width: 360px) {
		.links {
			gap: 0.7rem;
		}
		.links .button {
			padding-inline: 0.7rem;
		}
	}
</style>
