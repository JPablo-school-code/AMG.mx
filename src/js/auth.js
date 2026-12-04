import { supabase } from './supabaseClient.js';

const PROFILE_FIELDS = 'id,nombre,email,rol';

const authDialog = document.querySelector('#auth-dialog');
const authOpenButton = document.querySelector('#auth-open');
const authCloseButton = document.querySelector('#auth-close');
const signInForm = document.querySelector('#signin-form');
const signUpForm = document.querySelector('#signup-form');
const authFeedback = document.querySelector('#auth-feedback');
const accountFeedback = document.querySelector('#account-feedback');
const accountView = document.querySelector('#account-view');
const accountName = document.querySelector('#account-name');
const signOutButton = document.querySelector('#signout-button');

let authRequest = 0;
let currentProfile = null;
let authListenerRegistered = false;
let authInitialized = false;

function dispatchAuthState() {
  window.dispatchEvent(
    new CustomEvent('amg:auth-state', {
      detail: { profile: currentProfile, ready: authInitialized },
    }),
  );
}

function showFeedback(element, message, kind = 'info') {
  element.textContent = message;
  element.hidden = !message;
  element.classList.toggle('is-error', kind === 'error');
  element.classList.toggle('is-success', kind === 'success');
}

function setCurrentProfile(profile) {
  currentProfile = profile;
  authOpenButton.hidden = Boolean(profile);
  accountView.hidden = !profile;
  accountName.textContent = profile?.nombre || profile?.email || '';
  authOpenButton.setAttribute(
    'aria-label',
    profile ? `Sesión iniciada como ${accountName.textContent}` : 'Iniciar sesión',
  );
  dispatchAuthState();
}

function getNameFromUser(user) {
  return String(
    user.user_metadata?.nombre ?? user.email?.split('@')[0] ?? 'Cliente',
  ).trim();
}

function validateProfile(profile, user) {
  if (!profile || String(profile.id) !== String(user.id)) {
    throw new Error('El perfil de Supabase no corresponde al usuario autenticado.');
  }
  if (typeof profile.rol !== 'string' || !profile.rol.trim()) {
    throw new Error('El perfil de Supabase no tiene un rol asignado.');
  }
  return profile;
}

async function getOrCreateProfile(user) {
  if (!supabase) throw new Error('Supabase no está configurado.');

  const { data: existingProfile, error: selectError } = await supabase
    .from('profiles')
    .select(PROFILE_FIELDS)
    .eq('id', user.id)
    .maybeSingle();

  if (selectError) throw selectError;
  if (existingProfile) return validateProfile(existingProfile, user);

  const profile = {
    id: user.id,
    nombre: getNameFromUser(user),
    email: user.email ?? '',
    rol: 'cliente',
  };
  const { data, error } = await supabase
    .from('profiles')
    .insert(profile)
    .select(PROFILE_FIELDS)
    .single();

  if (error) {
    if (error.code === '23505') {
      const { data: concurrentProfile, error: retryError } = await supabase
        .from('profiles')
        .select(PROFILE_FIELDS)
        .eq('id', user.id)
        .maybeSingle();
      if (retryError) throw retryError;
      if (concurrentProfile) return validateProfile(concurrentProfile, user);
    }
    throw error;
  }

  return validateProfile(data, user);
}

function readableAuthError(error) {
  const message = String(error?.message ?? '').toLowerCase();
  if (message.includes('invalid login credentials')) {
    return 'El correo o la contraseña no son correctos.';
  }
  if (message.includes('already registered') || message.includes('already been registered')) {
    return 'Ya existe una cuenta con ese correo. Prueba iniciar sesión.';
  }
  if (message.includes('email not confirmed')) {
    return 'Confirma tu correo desde el enlace que te enviamos antes de iniciar sesión.';
  }
  if (message.includes('password')) {
    return 'La contraseña no cumple los requisitos de seguridad.';
  }
  if (message.includes('fetch') || message.includes('network')) {
    return 'No pudimos conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.';
  }
  return error?.message || 'Ocurrió un error. Inténtalo de nuevo.';
}

function switchAuthTab(mode) {
  const isSignIn = mode === 'signin';
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    const active = tab.dataset.authTab === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  signInForm.hidden = !isSignIn;
  signUpForm.hidden = isSignIn;
  showFeedback(authFeedback, '');
}

export function isAuthenticated() {
  return Boolean(currentProfile);
}

export function getCurrentProfile() {
  return currentProfile;
}

export function isAuthInitialized() {
  return authInitialized;
}

export function openAuthDialog(message = '') {
  if (!authDialog) return;
  switchAuthTab('signin');
  showFeedback(authFeedback, message);
  if (!authDialog.open) authDialog.showModal();
}

export function requireAuthenticatedUser(message) {
  if (isAuthenticated()) return true;
  openAuthDialog(message);
  return false;
}

async function runFormAction(form, submitAction) {
  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  showFeedback(authFeedback, '');

  try {
    await submitAction(new FormData(form));
  } catch (error) {
    console.error('Falló una operación de autenticación.', error);
    showFeedback(authFeedback, readableAuthError(error), 'error');
  } finally {
    submitButton.disabled = false;
  }
}

function bindAuthUI() {
  authOpenButton.addEventListener('click', () => {
    openAuthDialog();
  });

  authCloseButton.addEventListener('click', () => authDialog.close());
  authDialog.addEventListener('click', (event) => {
    if (event.target === authDialog) authDialog.close();
  });

  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const nextMode = tab.dataset.authTab === 'signin' ? 'signup' : 'signin';
      switchAuthTab(nextMode);
      document.querySelector(`[data-auth-tab="${nextMode}"]`).focus();
    });
  });

  signInForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void runFormAction(signInForm, async (formData) => {
      const profile = await signIn(
        String(formData.get('email')).trim(),
        String(formData.get('password')),
      );
      setCurrentProfile(profile);
      showFeedback(accountFeedback, `Hola, ${profile.nombre}.`, 'success');
      authDialog.close();
      signInForm.reset();
    });
  });

  signUpForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void runFormAction(signUpForm, async (formData) => {
      const result = await signUp(
        String(formData.get('nombre')).trim(),
        String(formData.get('email')).trim(),
        String(formData.get('password')),
      );

      signUpForm.reset();
      if (result.needsEmailConfirmation) {
        showFeedback(
          authFeedback,
          'Tu cuenta se creó. Revisa tu correo para confirmar la dirección antes de iniciar sesión.',
          'success',
        );
        return;
      }

      setCurrentProfile(result.profile);
      showFeedback(accountFeedback, `Bienvenido, ${result.profile.nombre}.`, 'success');
      authDialog.close();
    });
  });

  signOutButton.addEventListener('click', async () => {
    signOutButton.disabled = true;
    showFeedback(accountFeedback, '');
    try {
      await signOut();
      showFeedback(accountFeedback, 'Cerraste sesión correctamente.', 'success');
    } catch (error) {
      console.error('No se pudo cerrar la sesión.', error);
      showFeedback(accountFeedback, readableAuthError(error), 'error');
    } finally {
      signOutButton.disabled = false;
    }
  });
}

export async function signUp(nombre, email, password) {
  if (!supabase) throw new Error('Configura Supabase para crear una cuenta.');

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { nombre } },
  });
  if (error) throw error;
  if (!data.user) throw new Error('Supabase no devolvió el usuario recién creado.');

  if (!data.session) {
    return { user: data.user, profile: null, needsEmailConfirmation: true };
  }

  try {
    const profile = await getOrCreateProfile(data.user);
    return { user: data.user, profile, needsEmailConfirmation: false };
  } catch (error) {
    throw new Error(
      'La cuenta se creó, pero no se pudo guardar o leer su perfil. Revisa la configuración de profiles.',
      { cause: error },
    );
  }
}

export async function signIn(email, password) {
  if (!supabase) throw new Error('Configura Supabase para iniciar sesión.');

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.user) throw new Error('Supabase no devolvió el usuario de la sesión.');

  try {
    return await getOrCreateProfile(data.user);
  } catch (error) {
    throw new Error(
      'Iniciaste sesión, pero no se pudo cargar tu perfil. Revisa las políticas de la tabla profiles.',
      { cause: error },
    );
  }
}

export async function signOut() {
  if (!supabase) throw new Error('Supabase no está configurado.');
  const { error } = await supabase.auth.signOut();
  if (error) throw error;

  authRequest += 1;
  setCurrentProfile(null);
}

export async function checkUserSession() {
  if (!supabase) {
    setCurrentProfile(null);
    return null;
  }

  const request = ++authRequest;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (request !== authRequest) return currentProfile;
  if (!data.session?.user) {
    setCurrentProfile(null);
    return null;
  }

  const profile = await getOrCreateProfile(data.session.user);
  if (request === authRequest) setCurrentProfile(profile);
  return profile;
}

export async function initializeAuth() {
  if (!authDialog || authListenerRegistered) return;
  authListenerRegistered = true;
  bindAuthUI();

  if (supabase) {
    supabase.auth.onAuthStateChange((_event, session) => {
      const request = ++authRequest;
      window.setTimeout(() => {
        if (request !== authRequest) return;
        if (!session?.user) {
          setCurrentProfile(null);
          return;
        }

        void getOrCreateProfile(session.user)
          .then((profile) => {
            if (request === authRequest) setCurrentProfile(profile);
          })
          .catch((error) => {
            console.error('No se pudo cargar el perfil de la sesión activa.', error);
            if (request === authRequest) {
              setCurrentProfile(null);
              showFeedback(
                accountFeedback,
                'La sesión está activa, pero no se pudo cargar el perfil de usuario.',
                'error',
              );
            }
          });
      }, 0);
    });
  }

  try {
    await checkUserSession();
  } catch (error) {
    console.error('No se pudo comprobar la sesión de Supabase.', error);
    setCurrentProfile(null);
    showFeedback(accountFeedback, readableAuthError(error), 'error');
  } finally {
    authInitialized = true;
    dispatchAuthState();
  }
}
