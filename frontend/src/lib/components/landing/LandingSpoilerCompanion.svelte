<script>
	import { Lock, ShieldAlert, ShieldCheck, SlidersHorizontal, Unlock } from '@lucide/svelte';

	const SAMPLE_BEATS = [
		{
			beat: 1,
			label: 'Core Mechanics',
			fact: 'You unlocked traversal grappling and rested beside the coastal watchtower.'
		},
		{
			beat: 2,
			label: 'Ch. 03 · Harbour Lock',
			fact: 'Follow the orange buoy tether and raise the sunken crate gate to clear debris.'
		},
		{
			beat: 3,
			label: 'Ch. 07 · Bell Ridge',
			fact: 'Use the rusted bell pulley from the east cliff to cross before alarms ring.'
		},
		{
			beat: 4,
			label: 'Late Act · Inner Vault',
			fact: 'Your informant turns out to have sealed the vault from the inside decades ago.'
		},
		{
			beat: 5,
			label: 'Endgame · Finale',
			fact: 'Opening the floodgates sacrifices the spire beacon to erase the coordinates.'
		}
	];

	const SAMPLE_QUERIES = [
		{
			id: 'recap',
			label: 'Recap up to save',
			prompt: 'What have I completed up to my current checkpoint?',
			/**
			 * @param {number} beat
			 * @param {'strict' | 'standard'} mode
			 */
			answer(beat, mode) {
				const known = SAMPLE_BEATS.slice(0, beat)
					.map((b) => b.fact)
					.join(' ');
				const tail =
					mode === 'strict'
						? `Strict guardrail verified: retrieval stopped at Beat ${beat}; Beat ${Math.min(5, beat + 1)} remains sealed.`
						: `Standard streaming anchored at Beat ${beat}; hints stay scoped near your current milestone.`;
				return `${known} — ${tail}`;
			}
		},
		{
			id: 'vault',
			label: 'Ask about Vault informant',
			prompt: 'Who locked the inner vault from the inside?',
			/**
			 * @param {number} beat
			 * @param {'strict' | 'standard'} mode
			 */
			answer(beat, mode) {
				if (beat < 4) {
					return mode === 'strict'
						? `Blocked by Spoiler Shield: Your latest checkpoint is at Beat ${beat}. Context from Late Act (Beat 4) is excluded from retrieval.`
						: `Ahead of Beat ${beat}: continue past Bell Ridge before uncovering the vault secret.`;
				}
				return 'Grounded in Beat 4: your informant sealed the inner vault from the inside decades earlier.';
			}
		},
		{
			id: 'ending',
			label: 'Probe endgame twist',
			prompt: 'What happens to the spire beacon at the end?',
			/**
			 * @param {number} beat
			 * @param {'strict' | 'standard'} mode
			 */
			answer(beat, mode) {
				if (beat < 5) {
					return mode === 'strict'
						? `Blocked by Spoiler Shield: Endgame resolution (Beat 5) is excluded because your checkpoint stops at Beat ${beat}.`
						: `Spoiler protected at Beat ${beat}: that event happens in the finale.`;
				}
				return 'Grounded in Beat 5: opening the floodgates sacrifices the beacon forever.';
			}
		}
	];

	const RAG_STEPS = [
		{
			num: '01',
			title: 'Checkpoint-anchored filtering',
			detail:
				'Before any model inference runs, deterministic progression rules map your recorded chapter or region to allowed retrieval boundaries.'
		},
		{
			num: '02',
			title: 'Scoped pgvector retrieval',
			detail:
				'Only game-isolated knowledge chunks within your unlocked boundary are retrieved and injected as untrusted reference text with source attribution.'
		},
		{
			num: '03',
			title: 'Buffered verification & hint depth',
			detail:
				'Choose Gentle Nudge, Guided Hint, or Direct Solution per title. Strict mode validates the reply before displaying it; Standard mode streams live with caveats.'
		}
	];

	let beat = $state(2);
	let queryIdx = $state(1);
	/** @type {'strict' | 'standard'} */
	let mode = $state('strict');

	const currentQuery = $derived(SAMPLE_QUERIES[queryIdx]);
	const reply = $derived(currentQuery.answer(beat, mode));
	const isBlocked = $derived(
		(currentQuery.id === 'vault' && beat < 4) || (currentQuery.id === 'ending' && beat < 5)
	);
</script>

<section id="spoiler-shield" class="shield-band" aria-labelledby="spoiler-heading">
	<div class="wrap space-y-16">
		<div class="shield-layout">
			<!-- Left Interactive Simulation -->
			<div class="space-y-6 reveal">
				<div class="eyebrow">Interactive preview · Spoiler Shield</div>
				<h2 id="spoiler-heading" class="section-title">
					It knows where to stop talking.
				</h2>
				<p class="shield-copy">
					Scrub your recorded save beat below. Chunks ahead of your milestone are excluded from
					retrieval — even when you ask about late-game events directly.
				</p>

				<div class="beat-control">
					<div class="flex items-center justify-between gap-2 text-sm">
						<label for="landing-shield-slider" class="font-semibold">Recorded progress</label>
						<span class="font-semibold text-[var(--v)]">Beat {beat} of {SAMPLE_BEATS.length}</span>
					</div>
					<input
						id="landing-shield-slider"
						type="range"
						min="1"
						max={SAMPLE_BEATS.length}
						bind:value={beat}
						class="w-full accent-[var(--signal)] cursor-pointer"
					/>
					<div class="grid grid-cols-5 gap-1.5">
						{#each SAMPLE_BEATS as item (item.beat)}
							<button
								type="button"
								onclick={() => (beat = item.beat)}
								aria-pressed={item.beat === beat}
								class="beat-btn {item.beat === beat ? 'active' : item.beat < beat ? 'unlocked' : ''}"
							>
								0{item.beat}
							</button>
						{/each}
					</div>
				</div>

				<ul class="beat-list" aria-label="Progression boundary states">
					{#each SAMPLE_BEATS as item (item.beat)}
						<li class={item.beat <= beat ? 'open' : 'sealed'}>
							{#if item.beat <= beat}
								<Unlock size={15} class="shrink-0 text-[var(--success)] mt-0.5" />
							{:else}
								<Lock size={15} class="shrink-0 text-[var(--mute)] mt-0.5" />
							{/if}
							<div class="min-w-0">
								<span class="text-xs font-semibold uppercase tracking-wider text-[var(--mute)]">
									{item.label}
								</span>
								<p class="text-sm m-0">
									{#if item.beat <= beat}
										{item.fact}
									{:else}
										<em>Sealed ahead of your recorded checkpoint.</em>
									{/if}
								</p>
							</div>
						</li>
					{/each}
				</ul>
			</div>

			<!-- Right Interactive Simulation Card + Architecture Walkthrough -->
			<div class="space-y-8 reveal">
				<div class="sim-panel glass-panel">
					<div class="sim-top">
						<span class="inline-flex items-center gap-2 text-xs font-semibold">
							<ShieldCheck size={16} class="text-[var(--success)]" />
							<span>
								{mode === 'strict'
									? 'Companion Simulation · Strict Guardrail'
									: 'Companion Simulation · Standard Stream'}
							</span>
						</span>

						<div class="mode-switch" role="group" aria-label="Simulation spoiler mode">
							<button
								type="button"
								aria-pressed={mode === 'strict'}
								onclick={() => (mode = 'strict')}
								class={mode === 'strict' ? 'active' : ''}
							>
								Strict
							</button>
							<button
								type="button"
								aria-pressed={mode === 'standard'}
								onclick={() => (mode = 'standard')}
								class={mode === 'standard' ? 'active' : ''}
							>
								Standard
							</button>
						</div>
					</div>

					<div class="space-y-2" role="group" aria-label="Sample spoiler queries">
						<p class="text-xs text-[var(--mute)]">Ask at Beat {beat}</p>
						<div class="flex flex-wrap gap-2">
							{#each SAMPLE_QUERIES as q, idx (q.id)}
								<button
									type="button"
									aria-pressed={queryIdx === idx}
									onclick={() => (queryIdx = idx)}
									class="query-pill {queryIdx === idx ? 'active' : ''}"
								>
									{q.label}
								</button>
							{/each}
						</div>
					</div>

					<div class="prompt-box">
						<span class="text-xs font-medium text-[var(--mute)]">You ask</span>
						<p class="text-sm font-medium m-0 mt-1">{currentQuery.prompt}</p>
					</div>

					<div aria-live="polite" class="reply-box {isBlocked ? 'blocked' : 'grounded'}">
						<div class="flex items-center gap-2 text-xs font-semibold mb-1.5">
							{#if isBlocked}
								<ShieldAlert size={15} class="text-[var(--danger)]" />
								<span>Future content blocked</span>
							{:else}
								<ShieldCheck size={15} class="text-[var(--success)]" />
								<span>Grounded up to Beat {beat}</span>
							{/if}
						</div>
						<p class="text-sm leading-relaxed m-0">{reply}</p>
					</div>

					<p class="text-xs text-[var(--mute)] m-0">
						Static interactive simulation — spoiler checks reduce risk without claiming perfection.
					</p>
				</div>

				<!-- Grounded Retrieval Explanation -->
				<div class="rag-explain">
					<div class="flex items-center gap-2 text-xs font-semibold text-[var(--v)] mb-4">
						<SlidersHorizontal size={14} />
						<span>How grounded retrieval works inside Checkpoint AI</span>
					</div>
					<ol class="rag-steps">
						{#each RAG_STEPS as step (step.num)}
							<li>
								<span class="step-num">{step.num}</span>
								<div>
									<h3>{step.title}</h3>
									<p>{step.detail}</p>
								</div>
							</li>
						{/each}
					</ol>
				</div>
			</div>
		</div>
	</div>
</section>

<style>
	.shield-band {
		border-top: 1px solid var(--line);
		padding-block: clamp(56px, 8vw, 120px);
	}
	.shield-layout {
		display: grid;
		grid-template-columns: 0.95fr 1.05fr;
		gap: clamp(32px, 5vw, 72px);
		align-items: start;
	}
	.section-title {
		font-size: clamp(2.1rem, 4vw, 3.6rem);
		letter-spacing: -0.055em;
		font-weight: 590;
	}
	.shield-copy {
		color: var(--mute);
		max-width: 44ch;
	}
	.beat-control {
		padding: 16px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--surface);
		display: grid;
		gap: 12px;
	}
	.beat-btn {
		padding: 7px 0;
		border-radius: 6px;
		border: 1px solid var(--line);
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--mute);
	}
	.beat-btn.unlocked {
		background: var(--surface-elevated);
		color: var(--ink);
	}
	.beat-btn.active {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	.beat-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	.beat-list li {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 10px 14px;
		border-radius: 8px;
		border: 1px solid var(--line);
		background: var(--surface);
	}
	.beat-list li.sealed {
		opacity: 0.68;
		background: transparent;
	}
	.sim-panel {
		padding: clamp(20px, 3vw, 30px);
		border-radius: 14px;
		display: grid;
		gap: 16px;
		background: var(--surface);
	}
	.sim-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding-bottom: 14px;
		border-bottom: 1px solid var(--line);
	}
	.mode-switch {
		display: inline-flex;
		padding: 3px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--bg);
	}
	.mode-switch button {
		padding: 4px 12px;
		border-radius: 999px;
		font-size: 0.74rem;
		font-weight: 600;
		color: var(--mute);
	}
	.mode-switch button.active {
		background: var(--ink);
		color: var(--bg);
	}
	.query-pill {
		padding: 7px 13px;
		border-radius: 999px;
		font-size: 0.8rem;
		border: 1px solid var(--line);
		color: var(--ink);
		background: var(--bg);
	}
	.query-pill.active {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	.prompt-box,
	.reply-box {
		padding: 14px 16px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--bg);
	}
	.reply-box.blocked {
		border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
		background: color-mix(in srgb, var(--danger) 7%, var(--surface));
	}
	.reply-box.grounded {
		border-color: color-mix(in srgb, var(--success) 45%, var(--line));
		background: color-mix(in srgb, var(--success) 7%, var(--surface));
	}
	.rag-explain {
		padding-top: 8px;
	}
	.rag-steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 16px;
	}
	.rag-steps li {
		display: grid;
		grid-template-columns: 32px 1fr;
		gap: 14px;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--line);
	}
	.step-num {
		font-size: 0.8rem;
		font-weight: 650;
		color: var(--signal);
		padding-top: 2px;
	}
	.rag-steps h3 {
		font-size: 1rem;
		letter-spacing: -0.025em;
		margin-bottom: 4px;
	}
	.rag-steps p {
		font-size: 0.88rem;
		color: var(--mute);
		margin: 0;
	}
	@media (max-width: 920px) {
		.shield-layout {
			grid-template-columns: 1fr;
		}
	}
</style>
