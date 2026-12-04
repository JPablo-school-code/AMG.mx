import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

function initializeSupabase() {
  const url = supabaseUrl?.trim();
  const anonKey = supabaseAnonKey?.trim();

  if (!url && !anonKey) return null;
  if (!url || !anonKey) {
    throw new Error(
      'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY juntas en el archivo .env.',
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch (error) {
    throw new Error('VITE_SUPABASE_URL no es una URL válida.', { cause: error });
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('VITE_SUPABASE_URL debe usar el protocolo HTTP o HTTPS.');
  }

  return createClient(url, anonKey);
}

export const supabase = initializeSupabase();
