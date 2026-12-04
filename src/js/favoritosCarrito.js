import { supabase } from './supabaseClient.js';

const FAVORITES_KEY = 'amg:favoritos';
const CART_KEY = 'amg:carrito';
const SALES_KEY = 'amg_ventas_admin';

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
let catalogProductAliases = new Map();
let resolveCatalogReady;
let pendingAccountUserId;
let pendingAccountPromise;
let guestMigrationPromise;
let salesMigrationUserId;
let salesMigrationPromise;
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

function readSales() {
  const stored = window.localStorage.getItem(SALES_KEY);
  if (!stored) return [];

  const sales = JSON.parse(stored);
  if (!Array.isArray(sales)) {
    throw new TypeError('El historial global de ventas no contiene una lista válida.');
  }
  return sales;
}

function restoreGuestState() {
  const guestState = readGuestState();
  favorites = guestState.favorites;
  cart = guestState.cart;
}

function setCatalogProductIds(productIds, fromSupabase, productAliases = {}) {
  catalogProductIds = new Set(productIds.map(String));
  catalogUsesSupabase = fromSupabase;
  catalogProductAliases = fromSupabase
    ? new Map(Object.entries(productAliases).map(([from, to]) => [String(from), String(to)]))
    : new Map();
  catalogReady = true;
  resolveCatalogReady();
  if (currentUser && ready && fromSupabase && !guestMigrationPromise) {
    guestMigrationPromise = migrateActiveGuestData().finally(() => {
      guestMigrationPromise = null;
    });
  }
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

async function migrateLegacySales(user) {
  if (!supabase || !user?.id) return;
  if (salesMigrationPromise && salesMigrationUserId === user.id) {
    return salesMigrationPromise;
  }

  salesMigrationUserId = user.id;
  salesMigrationPromise = (async () => {
    const sales = readSales();
    const userSales = sales.filter(
      (sale) => String(sale?.clienteId ?? '') === String(user.id) && sale?.id,
    );
    if (!userSales.length) return;

    for (const sale of userSales) {
      const { error } = await supabase.rpc('migrate_legacy_amg_order', {
        p_orden: sale,
      });
      if (error) throw error;
    }

    const migratedIds = new Set(userSales.map((sale) => String(sale.id)));
    const remainingSales = sales.filter(
      (sale) =>
        String(sale?.clienteId ?? '') !== String(user.id)
        || !migratedIds.has(String(sale?.id ?? '')),
    );
    if (remainingSales.length) {
      window.localStorage.setItem(SALES_KEY, JSON.stringify(remainingSales));
    } else {
      window.localStorage.removeItem(SALES_KEY);
    }
    window.dispatchEvent(new CustomEvent('amg:sales-updated', {
      detail: { userId: user.id },
    }));
  })();

  const migration = salesMigrationPromise;
  try {
    await migration;
  } finally {
    if (salesMigrationPromise === migration) {
      salesMigrationPromise = null;
      salesMigrationUserId = undefined;
    }
  }
}

async function mergeGuestData(user, remoteFavorites, remoteCart, guestState) {
  if (!catalogReady) await catalogReadyPromise;
  if (!catalogUsesSupabase) return { remoteFavorites, remoteCart };

  const remainingFavorites = [];
  for (const guestProductId of guestState.favorites) {
    const productId = catalogProductAliases.get(guestProductId) ?? guestProductId;
    if (!catalogProductIds.has(productId)) {
      remainingFavorites.push(guestProductId);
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
    const productId = catalogProductAliases.get(guestItem.productId) ?? guestItem.productId;
    if (!catalogProductIds.has(productId)) {
      remainingCart.push(guestItem);
      continue;
    }

    const existing = remoteCart.find(
      (item) =>
        item.productId === productId && item.size === guestItem.size,
    );
    if (existing) {
      const quantity = existing.quantity + guestItem.quantity;
      const { data, error } = await supabase
        .from('carrito')
        .update({ cantidad: quantity })
        .eq('usuario_id', user.id)
        .eq('producto_id', productId)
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
        producto_id: productId,
        talla_seleccionada: guestItem.size,
        cantidad: guestItem.quantity,
      });
      if (error) throw error;
      remoteCart.push({ ...guestItem, productId });
    }
  }

  keepUnmigratedGuestData(remainingFavorites, remainingCart);
  return { remoteFavorites, remoteCart };
}

async function migrateActiveGuestData() {
  const user = currentUser;
  const request = accountRequest;
  if (!user || !catalogUsesSupabase) return;

  try {
    const merged = await mergeGuestData(
      user,
      new Set(favorites),
      cart.map((item) => ({ ...item })),
      readGuestState(),
    );
    if (request !== accountRequest || currentUser?.id !== user.id) return;
    favorites = merged.remoteFavorites;
    cart = merged.remoteCart;
    notify();
  } catch (error) {
    if (request !== accountRequest) return;
    accountError = error;
    console.error('No se pudieron migrar los datos locales de la cuenta.', error);
    notify();
  }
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
    void migrateLegacySales(user).catch((error) => {
      console.error('No se pudieron migrar las compras locales a Supabase.', error);
    });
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
    .getSession()
    .then(({ data, error }) => {
      if (error) throw error;
      return loadAccountState(data.session?.user ?? null);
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

async function updateCartQuantity(productId, size, quantity) {
  assertCanWrite();
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError('La cantidad debe ser un entero mayor que cero.');
  }

  const id = String(productId);
  const selectedSize = String(size);
  const existing = cart.find(
    (item) => item.productId === id && item.size === selectedSize,
  );
  if (!existing) throw new Error('No se encontró el artículo del carrito.');
  if (existing.quantity === quantity) return;

  const nextCart = cart.map((item) =>
    item.productId === id && item.size === selectedSize
      ? { ...item, quantity }
      : { ...item },
  );

  if (currentUser && supabase) {
    const { data, error } = await supabase
      .from('carrito')
      .update({ cantidad: quantity })
      .eq('usuario_id', currentUser.id)
      .eq('producto_id', id)
      .eq('talla_seleccionada', selectedSize)
      .select('producto_id');
    if (error) throw error;
    if (!data?.length) {
      throw new Error('No se encontró el artículo del carrito para actualizar.');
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

function normalizeRemoteOrder(order) {
  return {
    id: String(order.id ?? ''),
    fecha: String(order.fecha ?? ''),
    clienteId: String(order.clienteId ?? order.usuario_id ?? ''),
    clienteNombre: String(order.clienteNombre ?? order.cliente_nombre ?? ''),
    correo: String(order.correo ?? ''),
    articulos: Array.isArray(order.articulos) ? order.articulos : [],
    total: Number(order.total),
    estado: String(order.estado ?? ''),
    estadoEnvio: String(order.estadoEnvio ?? order.estado_envio ?? 'pendiente_preparacion'),
    guiaEnvio: String(order.guiaEnvio ?? order.guia_envio ?? ''),
    transportista: String(order.transportista ?? ''),
    metodoPago: String(order.metodoPago ?? order.metodo_pago ?? ''),
  };
}

async function getPurchaseHistory(userId) {
  if (!userId) return [];
  if (supabase) {
    if (!currentUser || String(currentUser.id) !== String(userId)) {
      throw new Error('No se encontró una sesión activa para consultar las compras.');
    }

    const { data, error } = await supabase
      .from('ordenes')
      .select(
        'id,fecha,usuario_id,cliente_nombre,correo,articulos,total,estado,metodo_pago,estado_envio,guia_envio,transportista',
      )
      .eq('usuario_id', userId)
      .order('fecha', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(normalizeRemoteOrder);
  }

  return readSales()
    .filter((sale) => String(sale?.clienteId ?? '') === String(userId))
    .sort((first, second) => Date.parse(second.fecha) - Date.parse(first.fecha))
    .map(normalizeRemoteOrder);
}

async function completePurchase(order, termsAccepted) {
  assertCanWrite();
  if (!currentUser) throw new Error('Inicia sesión para finalizar la compra.');
  if (termsAccepted !== true) {
    throw new Error('Debes aceptar las condiciones de compra y reembolso.');
  }
  if (!cart.length) throw new Error('No hay artículos en el carrito para pagar.');
  if (String(order?.clienteId ?? '') !== String(currentUser.id)) {
    throw new Error('La orden no corresponde a la cuenta activa.');
  }
  if (!Array.isArray(order.articulos) || order.articulos.length !== cart.length) {
    throw new Error('Los artículos de la orden no coinciden con el carrito.');
  }
  if (
    !order.articulos.every((line) => cart.some((item) => (
      item.productId === String(line.productoId)
      && item.size === String(line.talla)
      && item.quantity === Number(line.cantidad)
    )))
  ) {
    throw new Error('Los artículos de la orden cambiaron. Revisa el carrito e inténtalo de nuevo.');
  }
  const calculatedTotal = order.articulos.reduce((total, line) => (
    total + (Number(line.cantidad) * Number(line.precioUnitario))
  ), 0);
  if (
    !Number.isFinite(order.total)
    || order.total <= 0
    || !order.articulos.every((line) => (
      Number.isFinite(line.precioUnitario)
      && line.precioUnitario > 0
      && typeof line.esAMedida === 'boolean'
      && typeof line.liquidacionFinal === 'boolean'
      && Number(line.subtotal) === line.cantidad * line.precioUnitario
    ))
    || Math.round(calculatedTotal * 100) !== Math.round(order.total * 100)
  ) {
    throw new RangeError('El total y los subtotales de la orden no son válidos.');
  }

  const salesOrder = {
    id: String(order.id ?? ''),
    fecha: String(order.fecha ?? ''),
    clienteId: String(order.clienteId),
    clienteNombre: String(order.clienteNombre ?? '').trim(),
    correo: String(order.correo ?? '').trim(),
    articulos: order.articulos.map((line) => ({
      productoId: String(line.productoId),
      nombre: String(line.nombre),
      talla: String(line.talla),
      cantidad: Number(line.cantidad),
      precioUnitario: Number(line.precioUnitario),
      subtotal: Number(line.subtotal),
      esAMedida: line.esAMedida,
      liquidacionFinal: line.liquidacionFinal,
    })),
    total: Number(order.total),
    estado: 'pagada',
    metodoPago: 'simulado',
    politicaReembolsoAceptada: true,
  };
  if (
    !salesOrder.id
    || Number.isNaN(Date.parse(salesOrder.fecha))
    || !salesOrder.clienteNombre
    || !salesOrder.correo
  ) {
    throw new TypeError('Los datos de cliente o identificación de la orden no son válidos.');
  }

  if (supabase) {
    const { data, error } = await supabase.rpc('complete_amg_order', {
      p_cliente_nombre: salesOrder.clienteNombre,
      p_acepta_politica: termsAccepted,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object') {
      throw new Error('Supabase no devolvió la orden completada.');
    }

    const completedOrder = normalizeRemoteOrder(data);
    if (!completedOrder.id || !completedOrder.articulos.length || completedOrder.total <= 0) {
      throw new Error('La orden devuelta por Supabase está incompleta.');
    }
    cart = [];
    notify();
    return completedOrder;
  }

  const previousSales = readSales();
  const nextSales = [...previousSales, salesOrder];
  try {
    window.localStorage.setItem(SALES_KEY, JSON.stringify(nextSales));
  } catch (error) {
    throw new Error('No se pudo guardar la orden en el historial local de ventas.', {
      cause: error,
    });
  }

  try {
    if (currentUser && supabase) {
      const { error } = await supabase
        .from('carrito')
        .delete()
        .eq('usuario_id', currentUser.id);
      if (error) throw error;
    } else {
      saveGuestArray(CART_KEY, []);
    }
  } catch (error) {
    try {
      window.localStorage.setItem(SALES_KEY, JSON.stringify(previousSales));
    } catch (rollbackError) {
      console.error('No se pudo revertir la orden después de fallar el vaciado del carrito.', rollbackError);
      throw new Error('No se pudo vaciar el carrito y la orden quedó guardada en el registro local.', {
        cause: error,
      });
    }
    throw new Error('No se pudo vaciar el carrito. La orden no se confirmó.', {
      cause: error,
    });
  }

  cart = [];
  notify();
  return salesOrder;
}

export const favoritosCarrito = {
  initialize,
  subscribe,
  getSnapshot,
  setCatalogProductIds,
  toggleFavorite,
  addToCart,
  updateCartQuantity,
  removeFromCart,
  completePurchase,
  getPurchaseHistory,
};
