// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { SupabaseClient, User } from '@supabase/supabase-js';

declare global {
	namespace App {
		interface VerifiedUserSummary {
			id: string;
			email: string | null;
			user_metadata: {
				full_name: string | null;
				avatar_url: string | null;
			};
		}

		// interface Error {}
		interface Locals {
			supabase: SupabaseClient | null;
			safeGetSession: () => Promise<{ user: User | null }>;
		}
		interface PageData {
			user: VerifiedUserSummary | null;
			supabase?: SupabaseClient | null;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
