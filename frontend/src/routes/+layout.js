import { isBrowser } from '@supabase/ssr';
import { createSupabaseBrowserClient } from '#lib/supabase/client.js';

/** @type {import('./$types').LayoutLoad} */
export async function load({ data, depends, fetch }) {
	depends('supabase:auth');

	const supabase = isBrowser() ? createSupabaseBrowserClient(fetch) : null;

	return {
		supabase,
		user: data.user
	};
}
