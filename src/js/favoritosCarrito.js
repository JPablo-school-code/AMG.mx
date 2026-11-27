import { supabase } from './supabaseClient.js';

const FAVORITES_KEY = 'amg:favoritos';
const CART_KEY = 'amg:carrito';

let currentUser = null;
let favorites = new Set();
let cart = [];
let ready = false;
let accountError = null;
let initializationPromise;
let accountRequest = 0;
let catalogReady = false;
let catalogUsesSupabase = false;
let catalogProductIds = new Set();
let resolveCatalogReady;
let pendingAccountUserId;
let pendingAccountPromise;
const catalogReadyPromise = new Promise((resolve) => {
  resolveCatalogReady = resolve;
});
const listeners = new Set();

function readGuestArray(key) {
  try {
    const stored = window.localStorage.getItem(key);
    if (!stored) return [];

    const value = JSON.parse(stored);
    if (Array.isArray(value)) return value;
    console.warn(`El contenido local de "${key}" no era una lista; se iniciará vacío.`);
  } catch (error) {
    console.warn(`No se pudo leer "${key}" del almacenamiento local.`, error);
  }

  return [];
}

function saveGuestArray(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    throw new Error(`No se pudo guardar "${key}" en el almacenamiento local.`, {
      cause: error,
    });
  }
}

function readGuestState() {
  return {
    favorites: new Set(
    readGuestArray(FAVORITES_KEY)
      .filter((id) => typeof id === 'string' || typeof id === 'number')
      .map(String),
    ),
    cart: readGuestArray(CART_KEY)
      .map((item) => ({
        productId: String(item?.productId ?? item?.producto_id ?? ''),
        size: String(item?.size ?? item?.talla_seleccionada ?? ''),
        quantity: Number(item?.quantity ?? item?.cantidad),
      }))
      .filter(
        (item) =>
          item.productId &&
          item.size &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0,
      ),
  };
}

function restoreGuestState() {
  const guestState = readGuestState();
  favorites = guestState.favorites;
  cart = guestState.cart;
}

function setCatalogProductIds(productIds, fromSupabase) {
  catalogProductIds = new Set(productIds.map(String));
  catalogUsesSupabase = fromSupabase;
  catalogReady = true;
  resolveCatalogReady();
}

function keepUnmigratedGuestData(guestFavorites, guestCart) {
  try {
    if (guestFavorites.length) {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(guestFavorites));
    } else {
      window.localStorage.removeItem(FAVORITES_KEY);
    }

    if (guestCart.length) {
      window.localStorage.setItem(CART_KEY, JSON.stringify(guestCart));
    } else {
      window.localStorage.removeItem(CART_KEY);
    }
  } catch (error) {
    console.warn('No se pudo limpiar el respaldo local ya sincronizado.', error);
  }
}

async function mergeGuestData(user, remoteFavorites, remoteCart, guestState) {
  if (!catalogReady) await catalogReadyPromise;
  if (!catalogUsesSupabase) return { remoteFavorites, remoteCart };

  const remainingFavorites = [];
  for (const productId of guestState.favorites) {
    if (!catalogProductIds.has(productId)) {
      remainingFavorites.push(productId);
      continue;
    }

    if (remoteFavorites.has(productId)) continue;
    const { error } = await supabase.from('favoritos').insert({
      usuario_id: user.id,
      producto_id: productId,
    });
    if (error) throw error;
    remoteFavorites.add(productId);
  }

  const remainingCart = [];
  for (const guestItem of guestState.cart) {
    if (!catalogProductIds.has(guestItem.productId)) {
      remainingCart.push(guestItem);
      continue;
    }

    const existing = remoteCart.find(
      (item) =>
        item.productId === guestItem.productId && item.size === guestItem.size,
    );
    if (existing) {
      const quantity = existing.quantity + guestItem.quantity;
      const { data, error } = await supabase
        .from('carrito')
        .update({ cantidad: quantity })
        .eq('usuario_id', user.id)
        .eq('producto_id', guestItem.productId)
        .eq('talla_seleccionada', guestItem.size)
        .select('producto_id');
      if (error) throw error;
      if (!data?.length) {
        throw new Error('No se encontró el artículo del carrito para sincronizar.');
      }
      existing.quantity = quantity;
    } else {
      const { error } = await supabase.from('carrito').insert({
        usuario_id: user.id,
        producto_id: guestItem.productId,
        talla_seleccionada: guestItem.size,
        cantidad: guestItem.quantity,
      });
      if (error) throw error;
      remoteCart.push({ ...guestItem });
    }
  }

  keepUnmigratedGuestData(remainingFavorites, remainingCart);
  return { remoteFavorites, remoteCart };
}

function getSnapshot() {
  return {
    isReady: ready,
    isAuthenticated: Boolean(currentUser),
    error: accountError ? String(accountError.message ?? accountError) : '',
    favorites: new Set(favorites),
    cart: cart.map((item) => ({ ...item })),
  };
}

function notify() {
  const state = getSnapshot();
  for (const listener of listeners) {
    try {
      listener(state);
    } catch (error) {
      console.error('Error al actualizar la interfaz de favoritos y carrito.', error);
    }
  }
}

function assertCanWrite() {
  if (!ready) {
    throw new Error('La sesión y el carrito todavía se están cargando. Inténtalo de nuevo.');
  }
  if (accountError) {
    throw new Error('No se pudo sincronizar tu cuenta. Revisa tu conexión e inténtalo de nuevo.');
  }
}

async function performLoadAccountState(user) {
  const request = ++accountRequest;
  const guestState = user ? readGuestState() : null;
  currentUser = user;
  ready = false;
  accountError = null;
  favorites = new Set();
  cart = [];
  notify();

  if (!user) {
    restoreGuestState();
    ready = true;
    notify();
    return;
  }

  try {
    const [favoritesResult, cartResult] = await Promise.all([
      supabase
        .from('favoritos')
        .select('producto_id')
        .eq('usuario_id', user.id),
      supabase
        .from('carrito')
        .select('producto_id,talla_seleccionada,cantidad')
        .eq('usuario_id', user.id),
    ]);

    if (favoritesResult.error) throw favoritesResult.error;
    if (cartResult.error) throw cartResult.error;
    if (request !== accountRequest) return;

    const remoteFavorites = new Set(
      (favoritesResult.data ?? [])
        .filter((row) => row.producto_id != null)
        .map((row) => String(row.producto_id)),
    );

    const remoteCart = (cartResult.data ?? [])
      .map((row) => ({
        productId: String(row.producto_id ?? ''),
        size: String(row.talla_seleccionada ?? ''),
        quantity: Number(row.cantidad),
      }))
      .filter(
        (item) =>
          item.productId &&
          item.size &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0,
      );
    const merged = guestState
      ? await mergeGuestData(user, remoteFavorites, remoteCart, guestState)
      : { remoteFavorites, remoteCart };
    if (request !== accountRequest) return;

    favorites = merged.remoteFavorites;
    cart = merged.remoteCart;
    ready = true;
    notify();
  } catch (error) {
    if (request !== accountRequest) return;
    accountError = error;
    ready = true;
    console.error('No se pudieron cargar favoritos o carrito desde Supabase.', error);
    notify();
  }
}

function loadAccountState(user) {
  const userId = user?.id ?? null;
  if (pendingAccountPromise && pendingAccountUserId === userId) {
    return pendingAccountPromise;
  }

  pendingAccountUserId = userId;
  pendingAccountPromise = performLoadAccountState(user);
  const request = pendingAccountPromise;
  request.finally(() => {
    if (pendingAccountPromise === request) {
      pendingAccountPromise = null;
      pendingAccountUserId = undefined;
    }
  });
  return request;
}

function initialize() {
  if (initializationPromise) return initializationPromise;

  restoreGuestState();
  if (!supabase) {
    ready = true;
    initializationPromise = Promise.resolve();
    notify();
    return initializationPromise;
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    // Defer database work until Supabase releases the auth callback lock.
    window.setTimeout(() => {
      void loadAccountState(session?.user ?? null);
    }, 0);
  });

  initializationPromise = supabase.auth
    .getUser()
    .then(({ data, error }) => {
      if (error) throw error;
      return loadAccountState(data.user);
    })
    .catch((error) => {
      accountError = error;
      ready = true;
      console.error('No se pudo verificar la sesión de Supabase.', error);
      notify();
    });

  return initializationPromise;
}

function subscribe(listener) {
  listeners.add(listener);
  listener(getSnapshot());
  return () => listeners.delete(listener);
}

async function toggleFavorite(productId) {
  assertCanWrite();
  const id = String(productId);
  const isFavorite = favorites.has(id);
  const nextFavorites = new Set(favorites);
  if (isFavorite) nextFavorites.delete(id);
  else nextFavorites.add(id);

  if (currentUser && supabase) {
    const result = isFavorite
      ? await supabase
          .from('favoritos')
          .delete()
          .eq('usuario_id', currentUser.id)
          .eq('producto_id', id)
      : await supabase
          .from('favoritos')
          .insert({ usuario_id: currentUser.id, producto_id: id });
    if (result.error) throw result.error;
  } else {
    saveGuestArray(FAVORITES_KEY, [...nextFavorites]);
  }

  favorites = nextFavorites;
  notify();
  return !isFavorite;
}

async function addToCart(productId, size) {
  assertCanWrite();
  const id = String(productId);
  const selectedSize = String(size);
  const existing = cart.find(
    (item) => item.productId === id && item.size === selectedSize,
  );
  const nextCart = cart.map((item) => ({ ...item }));
  const nextExisting = nextCart.find(
    (item) => item.productId === id && item.size === selectedSize,
  );
  if (nextExisting) nextExisting.quantity += 1;
  else nextCart.push({ productId: id, size: selectedSize, quantity: 1 });

  if (currentUser && supabase) {
    if (existing) {
      const { data, error } = await supabase
        .from('carrito')
        .update({ cantidad: existing.quantity + 1 })
        .eq('usuario_id', currentUser.id)
        .eq('producto_id', id)
        .eq('talla_seleccionada', selectedSize)
        .select('producto_id');
      if (error) throw error;
      if (!data?.length) {
        throw new Error('No se encontró el artículo del carrito para actualizar.');
      }
    } else {
      const { error } = await supabase.from('carrito').insert({
        usuario_id: currentUser.id,
        producto_id: id,
        talla_seleccionada: selectedSize,
        cantidad: 1,
      });
      if (error) throw error;
    }
  } else {
    saveGuestArray(CART_KEY, nextCart);
  }

  cart = nextCart;
  notify();
}

async function removeFromCart(productId, size) {
  assertCanWrite();
  const id = String(productId);
  const selectedSize = String(size);
  const nextCart = cart.filter(
    (item) => item.productId !== id || item.size !== selectedSize,
  );

  if (currentUser && supabase) {
    const { error } = await supabase
      .from('carrito')
      .delete()
      .eq('usuario_id', currentUser.id)
      .eq('producto_id', id)
      .eq('talla_seleccionada', selectedSize);
    if (error) throw error;
  } else {
    saveGuestArray(CART_KEY, nextCart);
  }

  cart = nextCart;
  notify();
}

export const favoritosCarrito = {
  initialize,
  subscribe,
  getSnapshot,
  setCatalogProductIds,
  toggleFavorite,
  addToCart,
  removeFromCart,
};
