-- Ejecutar manualmente desde Supabase SQL Editor como administrador,
-- después de crear estas cuentas en Authentication > Users.
-- Los roles privilegiados no se asignan desde el cliente.

INSERT INTO public.profiles (id, nombre, email, rol)
SELECT
  users.id,
  COALESCE(NULLIF(BTRIM(profiles.nombre), ''), SPLIT_PART(users.email, '@', 1)),
  users.email,
  CASE LOWER(users.email)
    WHEN 'amgadmin@gmail.com' THEN 'admin'
    WHEN 'sara@gmail.com' THEN 'cliente'
    WHEN 'amgcolaborador@gmail.com' THEN 'colaborador'
  END
FROM auth.users AS users
LEFT JOIN public.profiles AS profiles ON profiles.id = users.id
WHERE LOWER(users.email) IN (
  'amgadmin@gmail.com',
  'sara@gmail.com',
  'amgcolaborador@gmail.com'
)
ON CONFLICT (id) DO UPDATE
SET
  email = EXCLUDED.email,
  rol = EXCLUDED.rol;

SELECT email, rol
FROM public.profiles
WHERE LOWER(email) IN (
  'amgadmin@gmail.com',
  'sara@gmail.com',
  'amgcolaborador@gmail.com'
)
ORDER BY email;
