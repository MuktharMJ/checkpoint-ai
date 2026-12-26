<script>
	import { parseSafeMarkdown } from '#lib/utils/safeMarkdown.js';

	/** @type {{ content: string }} */
	let { content } = $props();

	const blocks = $derived(parseSafeMarkdown(content));
</script>

{#snippet inlineTokens(/** @type {import('#lib/utils/safeMarkdown.js').InlineToken[]} */ tokens)}
	{#each tokens as token}
		{#if token.type === 'strong'}
			<strong class="font-semibold text-[var(--ink)]">{token.text}</strong>
		{:else if token.type === 'em'}
			<em class="italic">{token.text}</em>
		{:else if token.type === 'code'}
			<code class="font-mono-meta text-[0.85em] px-1.5 py-0.5 bg-[var(--bg)] border border-[var(--line)] rounded-sm">
				{token.text}
			</code>
		{:else if token.type === 'link'}
			<a
				href={token.href}
				target="_blank"
				rel="noopener noreferrer"
				class="text-[var(--v)] hover:underline break-words"
			>
				{token.text}
			</a>
		{:else}
			{token.text}
		{/if}
	{/each}
{/snippet}

<div class="space-y-2.5 text-sm leading-relaxed text-[var(--ink)] break-words">
	{#each blocks as block}
		{#if block.type === 'heading'}
			{#if block.level === 1}
				<h3 class="text-base font-semibold tracking-tight text-[var(--ink)] pt-1">
					{@render inlineTokens(block.tokens)}
				</h3>
			{:else if block.level === 2}
				<h4 class="text-sm font-semibold tracking-tight text-[var(--ink)] pt-1">
					{@render inlineTokens(block.tokens)}
				</h4>
			{:else}
				<h5 class="text-xs font-semibold uppercase tracking-wider text-[var(--v)] pt-1">
					{@render inlineTokens(block.tokens)}
				</h5>
			{/if}
		{:else if block.type === 'blockquote'}
			<blockquote class="border-l-2 border-[var(--v)] pl-3 py-0.5 text-[var(--mute)] italic">
				{@render inlineTokens(block.tokens)}
			</blockquote>
		{:else if block.type === 'unordered_list'}
			<ul class="list-disc pl-5 space-y-1 text-[var(--ink)]">
				{#each block.items as item}
					<li>{@render inlineTokens(item)}</li>
				{/each}
			</ul>
		{:else if block.type === 'ordered_list'}
			<ol class="list-decimal pl-5 space-y-1 text-[var(--ink)]">
				{#each block.items as item}
					<li>{@render inlineTokens(item)}</li>
				{/each}
			</ol>
		{:else if block.type === 'code_block'}
			<pre class="p-3 bg-[var(--bg)] border border-[var(--line)] overflow-x-auto text-xs font-mono-meta leading-relaxed"><code>{block.code}</code></pre>
		{:else}
			<p class="m-0">{@render inlineTokens(block.tokens)}</p>
		{/if}
	{/each}
</div>
