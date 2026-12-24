<script>
	let saved = $state(false);
</script>

<section id="save" class="px-6 sm:px-10 lg:px-[6vw] lg:pl-[8vw] py-20 lg:py-28">
	<div class="space-y-16 lg:space-y-20">
		<p class="reveal font-display text-[clamp(2rem,4.8vw,4.6rem)] leading-[1.03] max-w-[15em]">
			A story should surprise you once. We won’t take that away.
		</p>
		<p class="reveal font-display text-[clamp(2rem,4.8vw,4.6rem)] leading-[1.03] max-w-[15em] ml-auto">
			Forty hours in, you shouldn’t need a wiki to remember why you’re here.
		</p>
		<p class="reveal font-display text-[clamp(2rem,4.8vw,4.6rem)] leading-[1.03] max-w-[15em]">
			Play slowly. Take a month off. Your place is kept.
		</p>
	</div>

	<div class="reveal text-center mt-24 space-y-5">
		<h2 class="font-display text-[clamp(2.5rem,6vw,5.4rem)]">Ready when you are.</h2>
		<div>
			<button
				type="button"
				onclick={() => (saved = true)}
				class="btn-chamfer text-base cursor-pointer"
			>
				{saved ? 'Place saved' : 'Save my place'}
			</button>
		</div>
		<p class="font-mono-meta text-xs text-[var(--mute)] min-h-[1.5rem]" role="status">
			{saved ? 'Preview only — user accounts and persistence are not enabled yet.' : ''}
		</p>
	</div>
</section>
