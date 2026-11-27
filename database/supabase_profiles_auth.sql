CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  nombre text NOT NULL,
  email text,
  rol text NOT NULL DEFAULT 'cliente'
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS amg_profiles_select_own ON public.profiles;
CREATE POLICY amg_profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS amg_profiles_insert_customer ON public.profiles;
CREATE POLICY amg_profiles_insert_customer
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id AND rol = 'cliente');

CREATE OR REPLACE FUNCTION public.handle_new_amg_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, nombre, email, rol)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'nombre'), ''),
      SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)
    ),
    NEW.email,
    'cliente'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_amg ON auth.users;
CREATE TRIGGER on_auth_user_created_amg
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_amg_user();
