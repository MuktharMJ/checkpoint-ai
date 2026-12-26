/**
 * Safe, zero-dependency Markdown-to-AST parser for AI companion responses.
 * Produces structured block and inline tokens for declarative Svelte rendering
 * with zero `{@html}` sinks and strict URL protocol validation.
 */

/**
 * @typedef {{ type: 'text' | 'strong' | 'em' | 'code', text: string } | { type: 'link', text: string, href: string }} InlineToken
 * @typedef {{ type: 'heading', level: 1 | 2 | 3, tokens: InlineToken[] }
 *   | { type: 'paragraph', tokens: InlineToken[] }
 *   | { type: 'blockquote', tokens: InlineToken[] }
 *   | { type: 'unordered_list', items: InlineToken[][] }
 *   | { type: 'ordered_list', items: InlineToken[][] }
 *   | { type: 'code_block', language: string, code: string }} MarkdownBlock
 */

/**
 * Validate external link URLs strictly to http(s) only.
 * @param {string} rawUrl
 * @returns {string | null}
 */
export function sanitizeLinkUrl(rawUrl) {
	if (typeof rawUrl !== 'string') return null;
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
			return parsed.href;
		}
		return null;
	} catch {
		return null;
	}
}

/**
 * Parse inline markdown formatting safely without raw HTML.
 * @param {string} text
 * @returns {InlineToken[]}
 */
export function parseInlineMarkdown(text) {
	if (!text) return [];

	/** @type {InlineToken[]} */
	const tokens = [];
	const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\n]+\))/g;
	let lastIndex = 0;
	let match;

	while ((match = pattern.exec(text)) !== null) {
		if (match.index > lastIndex) {
			tokens.push({ type: 'text', text: text.slice(lastIndex, match.index) });
		}

		const segment = match[0];
		if (segment.startsWith('`') && segment.endsWith('`')) {
			tokens.push({ type: 'code', text: segment.slice(1, -1) });
		} else if (segment.startsWith('**') && segment.endsWith('**')) {
			tokens.push({ type: 'strong', text: segment.slice(2, -2) });
		} else if (segment.startsWith('*') && segment.endsWith('*')) {
			tokens.push({ type: 'em', text: segment.slice(1, -1) });
		} else if (segment.startsWith('[')) {
			const closeBracket = segment.indexOf('](');
			const label = segment.slice(1, closeBracket);
			const rawHref = segment.slice(closeBracket + 2, -1);
			const safeHref = sanitizeLinkUrl(rawHref);
			if (safeHref) {
				tokens.push({ type: 'link', text: label, href: safeHref });
			} else {
				tokens.push({ type: 'text', text: label });
			}
		}

		lastIndex = pattern.lastIndex;
	}

	if (lastIndex < text.length) {
		tokens.push({ type: 'text', text: text.slice(lastIndex) });
	}

	return tokens;
}

/**
 * Parse Markdown text into safe structural blocks.
 * @param {string} source
 * @returns {MarkdownBlock[]}
 */
export function parseSafeMarkdown(source) {
	if (typeof source !== 'string' || !source.trim()) {
		return [];
	}

	const lines = source.replace(/\r\n/g, '\n').split('\n');
	/** @type {MarkdownBlock[]} */
	const blocks = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];
		const trimmed = line.trim();

		if (!trimmed) {
			i += 1;
			continue;
		}

		// Fenced code block
		if (trimmed.startsWith('```')) {
			const language = trimmed.slice(3).trim();
			const codeLines = [];
			i += 1;
			while (i < lines.length && !lines[i].trim().startsWith('```')) {
				codeLines.push(lines[i]);
				i += 1;
			}
			if (i < lines.length && lines[i].trim().startsWith('```')) {
				i += 1;
			}
			blocks.push({
				type: 'code_block',
				language,
				code: codeLines.join('\n')
			});
			continue;
		}

		// Heading (#, ##, ###)
		const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
		if (headingMatch) {
			const level = /** @type {1 | 2 | 3} */ (headingMatch[1].length);
			blocks.push({
				type: 'heading',
				level,
				tokens: parseInlineMarkdown(headingMatch[2].trim())
			});
			i += 1;
			continue;
		}

		// Blockquote
		if (trimmed.startsWith('>')) {
			const quoteLines = [];
			while (i < lines.length && lines[i].trim().startsWith('>')) {
				quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
				i += 1;
			}
			blocks.push({
				type: 'blockquote',
				tokens: parseInlineMarkdown(quoteLines.join(' '))
			});
			continue;
		}

		// Unordered list
		if (/^[-*]\s+/.test(trimmed)) {
			/** @type {InlineToken[][]} */
			const items = [];
			while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
				items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*]\s+/, '')));
				i += 1;
			}
			blocks.push({ type: 'unordered_list', items });
			continue;
		}

		// Ordered list
		if (/^\d+\.\s+/.test(trimmed)) {
			/** @type {InlineToken[][]} */
			const items = [];
			while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
				items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, '')));
				i += 1;
			}
			blocks.push({ type: 'ordered_list', items });
			continue;
		}

		// Paragraph
		const paraLines = [];
		while (i < lines.length) {
			const nextTrimmed = lines[i].trim();
			if (
				!nextTrimmed ||
				nextTrimmed.startsWith('```') ||
				/^#{1,3}\s+/.test(nextTrimmed) ||
				nextTrimmed.startsWith('>') ||
				/^[-*]\s+/.test(nextTrimmed) ||
				/^\d+\.\s+/.test(nextTrimmed)
			) {
				break;
			}
			paraLines.push(nextTrimmed);
			i += 1;
		}
		blocks.push({
			type: 'paragraph',
			tokens: parseInlineMarkdown(paraLines.join(' '))
		});
	}

	return blocks;
}
