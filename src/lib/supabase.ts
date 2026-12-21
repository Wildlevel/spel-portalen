import { createClient } from "@supabase/supabase-js";

// Publik projekt-URL och publik (publishable) nyckel – säkra att ha i webbläsaren.
// All åtkomst till data skyddas av Row Level Security i databasen.
export const SUPABASE_URL = "https://iwiwtoxnfyzezwlfolxt.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mp0z38XAW_qh3KrOJB75Lg_GvVjApI9";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "spelportal-auth" },
});
