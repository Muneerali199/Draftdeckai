import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type Database } from "@/types/supabase";
import { createClient } from "@supabase/supabase-js";

// Fall back to the placeholder project so local/preview environments without
// Supabase credentials still boot (mirrors the mock mode in lib/supabase/client.ts).
const FALLBACK_SUPABASE_URL = "https://your-project-id.supabase.co";
const FALLBACK_SUPABASE_ANON_KEY = "placeholder-anon-key";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_SUPABASE_URL;
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || FALLBACK_SUPABASE_ANON_KEY;

// Custom fetch with timeout and retry logic
const createFetchWithTimeout = (timeoutMs: number = 30000) => {
  return async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error: any) {
      clearTimeout(timeoutId);

      // Handle timeout errors
      if (error.name === "AbortError") {
        console.error("Request timeout:", { url: input, timeout: timeoutMs });
        throw new Error(`Request timeout after ${timeoutMs}ms`);
      }

      // Handle connection errors
      if (
        error.code === "UND_ERR_CONNECT_TIMEOUT" ||
        error.message?.includes("Connect Timeout Error")
      ) {
        console.error("Connection timeout:", error);
        throw new Error(
          "Unable to connect to authentication service. Please check your network connection.",
        );
      }

      throw error;
    }
  };
};

// Server Component Client - For Server Components
export const createServer = async () => {
  const { cookies } = await import("next/headers");
  const cookieStore = cookies();

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value;
      },
    },
    global: {
      fetch: createFetchWithTimeout(30000), // 30 second timeout
    },
  });
};

// Route Handler Client - For API Routes
export const createRoute = async () => {
  const { cookies } = await import("next/headers");
  const cookieStore = cookies();

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value, ...options });
        } catch (error) {
          // The `set` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing
          // user sessions.
        }
      },
      remove(name: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value: "", ...options });
        } catch (error) {
          // The `delete` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing
          // user sessions.
        }
      },
    },
    global: {
      fetch: createFetchWithTimeout(30000), // 30 second timeout
    },
  });
};

// Admin client using service_role key — bypasses RLS completely.
// Use ONLY in server-side cron jobs that need full database access.
// NEVER use this in client components or expose to the browser.
export function createSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}
