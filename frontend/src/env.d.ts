// Ambient declaration for SvelteKit runtime public env module
declare module '$env/dynamic/public' {
	export const env: Record<string, string | undefined>;
}
