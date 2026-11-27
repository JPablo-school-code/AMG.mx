import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

function initializeSupabase() {
  if (!supabaseUrl || !supabaseAnonKey) return null;

  try {
    return createClient(supabaseUrl, supabaseAnonKey);
  } catch (error) {
    console.error('No se pudo inicializar Supabase; se usará el catálogo de demostración.', error);
    return null;
  }
}

export const supabase = initializeSupabase();
