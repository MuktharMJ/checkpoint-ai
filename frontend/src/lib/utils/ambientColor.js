/**
 * Derive cohesive, restrained game-specific ambient RGB washes for hero lighting.
 * Uses genre + IGDB ID deterministically so external CDN CORS policies never break styling.
 */

const PALETTES = [
	{ primary: '107, 136, 196', secondary: '71, 100, 158' }, // Slate Blue (default flagship)
	{ primary: '196, 142, 92', secondary: '88, 128, 138' }, // Warm Ochre & Dusk Teal (Action/Adventure)
	{ primary: '182, 114, 96', secondary: '124, 98, 156' }, // Ember Amber & Slate Violet (RPG/Roguelike)
	{ primary: '94, 154, 144', secondary: '78, 108, 152' }, // Deep Glacial Teal & Indigo
	{ primary: '158, 126, 98', secondary: '92, 102, 132' } // Muted Bronze & Obsidian Blue
];

/**
 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry | null} game
 * @returns {{ primary: string, secondary: string }}
 */
export function getGameAmbientPalette(game) {
	if (!game) return PALETTES[0];
	const genres = Array.isArray(game.genres) ? game.genres.join(' ').toLowerCase() : '';
	if (genres.includes('adventure') || genres.includes('shooter')) {
		return PALETTES[1];
	}
	if (genres.includes('role-playing') || genres.includes('hack and slash')) {
		return PALETTES[2];
	}
	if (genres.includes('strategy') || genres.includes('indie')) {
		return PALETTES[3];
	}
	const idx = Math.abs(Number(game.id) || 0) % PALETTES.length;
	return PALETTES[idx];
}

/**
 * Progressive-enhancement View Transitions wrapper that respects prefers-reduced-motion.
 * @param {() => void | Promise<void>} updateFn
 */
export function runWithViewTransition(updateFn) {
	if (typeof document === 'undefined' || !('startViewTransition' in document)) {
		return Promise.resolve(updateFn());
	}
	const reduced =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (reduced) {
		return Promise.resolve(updateFn());
	}
	const vt = /** @type {any} */ (document).startViewTransition(updateFn);
	return vt?.finished ?? Promise.resolve();
}
