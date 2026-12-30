<script>
	import { page } from '$app/state';
	import { Plus, ArrowRight } from '@lucide/svelte';
	import Brand from '../Brand.svelte';

	const questions = [
		[
			'Does Checkpoint AI read my game saves?',
			'You log your own progress by chapter, mission, location or note. Your game saves stay untouched on your PC or console.'
		],
		[
			'Which games can I track?',
			'Search the IGDB catalog by title. Add games to your library and mark them as playing, completed, in your backlog or dropped.'
		],
		[
			'How does spoiler protection work?',
			'Your companion uses your latest checkpoint to anchor retrieval boundaries. Strict mode checks replies before showing them. Standard mode streams answers as they arrive. Neither can guarantee zero spoilers.'
		],
		[
			'Can I pick up on another device?',
			'Sign in to the same account to sync your library, checkpoints and game-isolated companion threads across devices.'
		]
	];
</script>

<footer class="wrap">
	<!-- Editorial Closing CTA -->
	<section class="closing-cta reveal" aria-label="Get started">
		<div class="eyebrow">Start your archive</div>
		<div class="cta-row">
			<h2>Never lose your place between sessions again.</h2>
			<div class="cta-actions">
				<a class="button" href={page.data.user ? '/dashboard' : '/register'}>
					{page.data.user ? 'Open dashboard' : 'Create free archive'}<ArrowRight size={17} />
				</a>
				{#if !page.data.user}
					<a class="button secondary" href="/login">Sign in</a>
				{/if}
			</div>
		</div>
	</section>

	<section id="faq" class="faq reveal">
		<h2>Questions</h2>
		<div>
			{#each questions as [q, a]}
				<details>
					<summary>{q}<Plus size={20} /></summary>
					<p>{a}</p>
				</details>
			{/each}
		</div>
	</section>

	<div class="base">
		<div class="flex flex-wrap items-center gap-4">
			<a href="/"><Brand /></a>
			<span class="text-xs text-[var(--mute)]">
				Game metadata and covers via IGDB. Trademarks belong to their owners.
			</span>
		</div>
		<a class="button" href={page.data.user ? '/dashboard' : '/register'}>
			{page.data.user ? 'Dashboard' : 'Get started'}<ArrowRight size={17} />
		</a>
	</div>
</footer>

<style>
	.closing-cta {
		border-top: 1px solid var(--line);
		padding-block: clamp(56px, 8vw, 120px);
		display: grid;
		gap: 24px;
	}
	.cta-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 2rem;
	}
	.cta-row h2 {
		font-size: clamp(2.1rem, 4.4vw, 4.1rem);
		letter-spacing: -0.055em;
		max-width: 17ch;
	}
	.cta-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}
	.faq {
		border-top: 1px solid var(--line);
		display: grid;
		grid-template-columns: 4fr 6fr;
		gap: 2rem;
		padding-block: clamp(56px, 8vw, 120px);
	}
	.faq h2 {
		font-size: clamp(2.2rem, 4vw, 4rem);
		letter-spacing: -0.06em;
	}
	details {
		border-bottom: 1px solid var(--line);
	}
	summary,
	.base {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	summary {
		padding-block: 23px;
		list-style: none;
		font-weight: 520;
		font-size: clamp(1rem, 1.42vw, 1.35rem);
		letter-spacing: -0.03em;
		cursor: pointer;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary :global(svg) {
		flex: none;
		transition: transform 0.25s;
	}
	details[open] :global(svg) {
		transform: rotate(45deg);
		color: var(--v);
	}
	p {
		max-width: 60ch;
		color: var(--mute);
		padding-bottom: 28px;
	}
	.base {
		border-top: 1px solid var(--line);
		padding-block: 34px;
	}
	@media (max-width: 800px) {
		.faq {
			display: block;
		}
		.faq h2 {
			margin-bottom: 24px;
		}
	}
</style>
