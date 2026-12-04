import { supabase } from './supabaseClient.js';
import { DEMO_PRODUCTS } from './catalogo.js';

const ADMIN_EMAIL = 'amgadmin@gmail.com';
const PAGE_SIZE = 500;
const adminToggle = document.querySelector('#admin-panel-toggle');
const adminPanel = document.querySelector('#admin-panel');
const adminClose = document.querySelector('#admin-panel-close');
const feedback = document.querySelector('#admin-panel-feedback');
const ordersList = document.querySelector('#admin-orders-list');
const supportList = document.querySelector('#admin-support-list');
const productsList = document.querySelector('#admin-products-list');
const inventoryHistoryList = document.querySelector('#admin-inventory-history-list');
const productForm = document.querySelector('#admin-product-form');
const productIdInput = document.querySelector('#admin-product-id');
const productSaveButton = document.querySelector('#admin-product-save');
const productCancelButton = document.querySelector('#admin-product-cancel');
const seedProductsButton = document.querySelector('#admin-seed-products');
const netIncomeKpi = document.querySelector('#admin-kpi-net-income');
const activeOrdersKpi = document.querySelector('#admin-kpi-active-orders');
const pendingSupportKpi = document.querySelector('#admin-kpi-pending-support');
const outOfStockKpi = document.querySelector('#admin-kpi-out-of-stock');
const currencyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});
const dateFormatter = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

let activeAdminId = null;
let channel = null;
let loadRequest = 0;
let reloadTimer = 0;
let products = [];

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showFeedback(message, isError = false) {
  feedback.textContent = message;
  feedback.hidden = !message;
  feedback.classList.toggle('is-error', isError);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Fecha no disponible' : dateFormatter.format(date);
}

async function fetchAll(table, columns, orderColumn, ascending = false) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order(orderColumn, { ascending })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

function renderKpis(orders, messages, inventory) {
  const netIncome = orders.reduce(
    (total, order) => total + (order.estado === 'reembolsada' ? 0 : Number(order.total) || 0),
    0,
  );
  const activeOrders = orders.filter(
    (order) => ['pagada', 'reembolso_solicitado', 'reembolso_denegado'].includes(order.estado),
  ).length;
  const pendingMessages = messages.filter((message) => message.estado === 'pendiente').length;
  const outOfStock = inventory.filter((product) => Number(product.stock) <= 0).length;
  netIncomeKpi.textContent = currencyFormatter.format(netIncome);
  activeOrdersKpi.textContent = String(activeOrders);
  pendingSupportKpi.textContent = String(pendingMessages);
  outOfStockKpi.textContent = String(outOfStock);
}

function createRefundActions(order, parent) {
  if (order.estado !== 'reembolso_solicitado') return;
  const actions = makeElement('div', 'admin-refund-actions');
  [
    ['aprobar', 'Aprobar reembolso', 'admin-primary-button'],
    ['denegar', 'Denegar reembolso', 'admin-refund-deny'],
  ].forEach(([decision, label, className]) => {
    const button = makeElement('button', className, label);
    button.type = 'button';
    button.addEventListener('click', () => {
      void processRefund(order.id, decision, button);
    });
    actions.append(button);
  });
  parent.append(actions);
}

async function processRefund(orderId, decision, button) {
  const actionLabel = decision === 'aprobar' ? 'aprobar' : 'denegar';
  if (!window.confirm(`¿Confirmas ${actionLabel} el reembolso de la orden ${orderId}?`)) return;
  button.disabled = true;
  try {
    const { error } = await supabase.rpc('process_amg_refund', {
      p_orden_id: orderId,
      p_decision: decision,
    });
    if (error) throw error;
    showFeedback(decision === 'aprobar'
      ? 'Reembolso aprobado; el stock fue restituido.'
      : 'Solicitud de reembolso denegada.');
    scheduleReload();
  } catch (error) {
    console.error('No se pudo resolver el reembolso.', error);
    showFeedback(`No se pudo resolver el reembolso. ${error.message ?? ''}`, true);
    button.disabled = false;
  }
}

function renderOrders(orders) {
  if (!orders.length) {
    ordersList.replaceChildren(makeElement('p', 'admin-empty-state', 'Todavía no hay ventas registradas.'));
    return;
  }

  ordersList.replaceChildren(...orders.map((order) => {
    const card = makeElement('article', 'admin-record-card');
    const heading = makeElement('div', 'admin-record-heading');
    heading.append(
      makeElement('h4', '', `Orden ${order.id}`),
      makeElement('time', '', formatDate(order.fecha)),
    );

    const customer = makeElement(
      'p',
      'admin-record-meta',
      `${order.cliente_nombre} · ${order.correo}`,
    );
    const lines = makeElement('ul', 'admin-record-items');
    for (const item of Array.isArray(order.articulos) ? order.articulos : []) {
      lines.append(makeElement(
        'li',
        '',
        `${item.nombre} · Talla ${item.talla} · ${item.cantidad} × ${currencyFormatter.format(Number(item.precioUnitario) || 0)}`,
      ));
    }

    const total = makeElement('p', 'admin-record-total');
    total.append(
      makeElement('span', '', `Estado: ${order.estado} · Pago ${order.metodo_pago} · Origen: ${order.origen}`),
      makeElement('strong', '', currencyFormatter.format(Number(order.total) || 0)),
    );
    card.append(heading, customer, lines, total);
    createRefundActions(order, card);
    return card;
  }));
}

async function updateSupportStatus(message, select) {
  select.disabled = true;
  try {
    const { data, error } = await supabase
      .from('mensajes_soporte')
      .update({ estado: select.value })
      .eq('id', message.id)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('No se encontró el mensaje para actualizar.');
    showFeedback('Estado del mensaje actualizado.');
    scheduleReload();
  } catch (error) {
    console.error('No se pudo actualizar el estado del mensaje.', error);
    select.value = message.estado;
    showFeedback(`No se pudo actualizar el mensaje. ${error.message ?? ''}`, true);
  } finally {
    select.disabled = false;
  }
}

function renderSupport(messages, orders) {
  if (!messages.length) {
    supportList.replaceChildren(makeElement('p', 'admin-empty-state', 'No hay mensajes de soporte.'));
    return;
  }

  const ordersById = new Map(orders.map((order) => [String(order.id), order]));
  supportList.replaceChildren(...messages.map((message) => {
    const card = makeElement('article', 'admin-record-card');
    const heading = makeElement('div', 'admin-record-heading');
    heading.append(
      makeElement('h4', '', message.asunto),
      makeElement('time', '', formatDate(message.fecha)),
    );
    card.append(
      heading,
      makeElement('p', 'admin-record-meta', `${message.remitente} · ${message.correo}`),
      makeElement('p', 'admin-support-body', message.cuerpo),
    );
    if (message.solicitud_tipo === 'reembolso' && message.orden_id) {
      const order = ordersById.get(String(message.orden_id));
      card.append(makeElement(
        'p',
        'admin-record-meta',
        `Solicitud de reembolso · Orden ${message.orden_id}${order ? ` · Estado: ${order.estado}` : ''}`,
      ));
      if (order) createRefundActions(order, card);
    }

    const statusRow = makeElement('div', 'admin-support-status');
    const statusLabel = makeElement('label', '', 'Estado');
    const statusSelect = makeElement('select', 'admin-status-select');
    statusSelect.setAttribute('aria-label', `Estado del mensaje: ${message.asunto}`);
    [
      ['pendiente', 'Pendiente'],
      ['en_proceso', 'En proceso'],
      ['resuelto', 'Resuelto'],
    ].forEach(([value, label]) => {
      const option = makeElement('option', '', label);
      option.value = value;
      option.selected = message.estado === value;
      statusSelect.append(option);
    });
    statusSelect.addEventListener('change', () => {
      void updateSupportStatus(message, statusSelect);
    });
    statusLabel.append(statusSelect);
    statusRow.append(statusLabel);
    card.append(statusRow);
    return card;
  }));
}

function renderInventoryHistory(movements) {
  if (!movements.length) {
    inventoryHistoryList.replaceChildren(makeElement(
      'p',
      'admin-empty-state',
      'Todavía no hay movimientos de inventario registrados.',
    ));
    return;
  }

  inventoryHistoryList.replaceChildren(...movements.slice(0, 200).map((movement) => {
    const card = makeElement('article', 'admin-inventory-movement');
    const heading = makeElement('div', 'admin-record-heading');
    heading.append(
      makeElement('h5', '', movement.producto_nombre),
      makeElement('time', '', formatDate(movement.created_at)),
    );
    card.append(
      heading,
      makeElement(
        'p',
        'admin-record-meta',
        `${movement.accion} · ${Number(movement.cantidad_cambio) > 0 ? '+' : ''}${movement.cantidad_cambio} piezas · ${movement.usuario_email}`,
      ),
    );
    return card;
  }));
}

function resetProductForm() {
  productForm.reset();
  productIdInput.value = '';
  productSaveButton.textContent = 'Añadir producto';
  productCancelButton.hidden = true;
}

function beginEditProduct(product) {
  productIdInput.value = product.id;
  productForm.elements.namedItem('nombre').value = product.nombre;
  productForm.elements.namedItem('descripcion').value = product.descripcion;
  productForm.elements.namedItem('precio').value = String(product.precio);
  productForm.elements.namedItem('categoria').value = product.categoria;
  productForm.elements.namedItem('genero').value = product.genero;
  productForm.elements.namedItem('color').value = product.color;
  productForm.elements.namedItem('materiales').value = product.materiales;
  productForm.elements.namedItem('stock').value = String(product.stock);
  productForm.elements.namedItem('es_a_medida').checked = Boolean(product.es_a_medida);
  productForm.elements.namedItem('liquidacion_final').checked = Boolean(product.liquidacion_final);
  productForm.elements.namedItem('imagen_url').value = product.imagen_url;
  productSaveButton.textContent = 'Guardar cambios';
  productCancelButton.hidden = false;
  productForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderProducts(nextProducts) {
  products = nextProducts;
  if (!products.length) {
    productsList.replaceChildren(makeElement(
      'p',
      'admin-empty-state',
      'No hay productos en Supabase. Importa las prendas iniciales o añade un producto.',
    ));
    return;
  }

  productsList.replaceChildren(...products.map((product) => {
    const card = makeElement('article', 'admin-product-card');
    const image = makeElement('img', 'admin-product-image');
    image.src = product.imagen_url;
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      image.hidden = true;
    }, { once: true });

    const info = makeElement('div', 'admin-product-info');
    info.append(
      makeElement('h4', '', product.nombre),
      makeElement(
        'p',
        'admin-record-meta',
        `${product.categoria} · ${product.genero} · ${product.color} · Stock: ${product.stock}`,
      ),
      makeElement('p', '', currencyFormatter.format(Number(product.precio) || 0)),
    );

    const actions = makeElement('div', 'admin-product-actions');
    const editButton = makeElement('button', 'text-button', 'Editar');
    editButton.type = 'button';
    editButton.addEventListener('click', () => beginEditProduct(product));
    const deleteButton = makeElement('button', 'text-button admin-delete-button', 'Eliminar');
    deleteButton.type = 'button';
    deleteButton.addEventListener('click', () => {
      void deleteProduct(product);
    });
    actions.append(editButton, deleteButton);
    card.append(image, info, actions);
    return card;
  }));
}

async function deleteProduct(product) {
  if (!window.confirm(`¿Eliminar "${product.nombre}" del inventario?`)) return;
  try {
    const { error } = await supabase.from('productos').delete().eq('id', product.id);
    if (error) throw error;
    if (productIdInput.value === product.id) resetProductForm();
    showFeedback('Producto eliminado del inventario.');
    window.dispatchEvent(new CustomEvent('amg:products-updated'));
    scheduleReload();
  } catch (error) {
    console.error('No se pudo eliminar el producto.', error);
    showFeedback(`No se pudo eliminar el producto. ${error.message ?? ''}`, true);
  }
}

async function loadDashboard() {
  if (!activeAdminId || !supabase) return;
  const request = ++loadRequest;
  showFeedback('Sincronizando los datos del panel…');

  try {
    const [orders, messages, inventory, inventoryHistory] = await Promise.all([
      fetchAll(
        'ordenes',
        'id,fecha,cliente_nombre,correo,articulos,total,estado,metodo_pago,origen,politica_reembolso_aceptada',
        'fecha',
      ),
      fetchAll(
        'mensajes_soporte',
        'id,fecha,remitente,correo,asunto,cuerpo,estado,solicitud_tipo,orden_id,condiciones_reembolso_confirmadas',
        'fecha',
      ),
      fetchAll(
        'productos',
        'id,nombre,descripcion,precio,categoria,genero,color,materiales,imagen_url,stock,es_a_medida,liquidacion_final',
        'nombre',
        true,
      ),
      fetchAll(
        'historial_inventario',
        'id,producto_id,producto_nombre,accion,cantidad_cambio,usuario_email,created_at',
        'created_at',
      ),
    ]);
    if (request !== loadRequest || !activeAdminId) return;
    renderOrders(orders);
    renderSupport(messages, orders);
    renderProducts(inventory);
    renderInventoryHistory(inventoryHistory);
    renderKpis(orders, messages, inventory);
    showFeedback(`${orders.length} ventas · ${messages.length} mensajes · ${inventory.length} productos · ${inventoryHistory.length} movimientos.`);
  } catch (error) {
    if (request !== loadRequest) return;
    console.error('No se pudo cargar el panel de administración.', error);
    showFeedback(
      `No se pudieron cargar los datos. Aplica el esquema SQL de Supabase y verifica los permisos. ${error.message ?? ''}`,
      true,
    );
  }
}

function scheduleReload() {
  window.clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => {
    void loadDashboard();
  }, 180);
}

function subscribeToChanges() {
  if (!supabase || channel || !activeAdminId) return;
  channel = supabase
    .channel(`amg-admin-${activeAdminId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ordenes' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mensajes_soporte' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'historial_inventario' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, () => {
      scheduleReload();
      window.dispatchEvent(new CustomEvent('amg:products-updated'));
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error(`El canal del panel administrativo terminó con estado ${status}.`);
        showFeedback('No se pudo mantener la actualización en tiempo real.', true);
      }
    });
}

function clearAdminData() {
  ordersList.replaceChildren();
  supportList.replaceChildren();
  productsList.replaceChildren();
  inventoryHistoryList.replaceChildren();
  products = [];
  netIncomeKpi.textContent = currencyFormatter.format(0);
  activeOrdersKpi.textContent = '0';
  pendingSupportKpi.textContent = '0';
  outOfStockKpi.textContent = '0';
  resetProductForm();
}

function setActiveTab(tabName) {
  document.querySelectorAll('[data-admin-tab]').forEach((tab) => {
    const active = tab.dataset.adminTab === tabName;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('[data-admin-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.adminPanel !== tabName;
  });
}

document.querySelectorAll('[data-admin-tab]').forEach((tab) => {
  tab.addEventListener('click', () => setActiveTab(tab.dataset.adminTab));
});

adminToggle.addEventListener('click', () => {
  const isOpening = adminPanel.hidden;
  adminPanel.hidden = !isOpening;
  adminToggle.setAttribute('aria-expanded', String(isOpening));
  if (isOpening) {
    adminPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    void loadDashboard();
  }
});

adminClose.addEventListener('click', () => {
  adminPanel.hidden = true;
  adminToggle.setAttribute('aria-expanded', 'false');
});

productCancelButton.addEventListener('click', resetProductForm);

productForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void saveProduct();
});

async function saveProduct() {
  const formData = new FormData(productForm);
  const id = String(formData.get('id') ?? '').trim();
  const price = Number(formData.get('precio'));
  const stock = Number(formData.get('stock'));
  const product = {
    nombre: String(formData.get('nombre') ?? '').trim(),
    descripcion: String(formData.get('descripcion') ?? '').trim(),
    precio: price,
    categoria: String(formData.get('categoria') ?? ''),
    genero: String(formData.get('genero') ?? ''),
    color: String(formData.get('color') ?? '').trim(),
    materiales: String(formData.get('materiales') ?? '').trim(),
    stock,
    es_a_medida: formData.get('es_a_medida') === 'on',
    liquidacion_final: formData.get('liquidacion_final') === 'on',
    imagen_url: String(formData.get('imagen_url') ?? '').trim(),
  };
  if (
    !product.nombre
    || !product.descripcion
    || !Number.isFinite(price)
    || price <= 0
    || !Number.isInteger(stock)
    || stock < 0
  ) {
    showFeedback('Completa los campos del producto con valores válidos.', true);
    return;
  }
  try {
    const imageUrl = new URL(product.imagen_url);
    if (!['http:', 'https:'].includes(imageUrl.protocol)) {
      throw new TypeError('La imagen debe usar HTTP o HTTPS.');
    }
  } catch (error) {
    showFeedback('Escribe una URL válida para la imagen del producto.', true);
    return;
  }

  productSaveButton.disabled = true;
  try {
    const result = id
      ? await supabase.from('productos').update(product).eq('id', id).select('id').maybeSingle()
      : await supabase
          .from('productos')
          .insert({ id: `amg-${crypto.randomUUID()}`, ...product })
          .select('id')
          .single();
    if (result.error) throw result.error;
    if (!result.data) throw new Error('No se encontró el producto para guardar los cambios.');
    resetProductForm();
    showFeedback(id ? 'Producto actualizado.' : 'Producto añadido al inventario.');
    window.dispatchEvent(new CustomEvent('amg:products-updated'));
    scheduleReload();
  } catch (error) {
    console.error('No se pudo guardar el producto.', error);
    showFeedback(`No se pudo guardar el producto. ${error.message ?? ''}`, true);
  } finally {
    productSaveButton.disabled = false;
  }
}

seedProductsButton.addEventListener('click', () => {
  void seedCatalog();
});

async function seedCatalog() {
  seedProductsButton.disabled = true;
  try {
    if (DEMO_PRODUCTS.length !== 70) {
      throw new Error(`El catálogo base contiene ${DEMO_PRODUCTS.length} productos; se esperaban 70.`);
    }
    showFeedback('Revisando el catálogo existente…');
    const existingProducts = await fetchAll(
      'productos',
      'id,nombre,categoria,genero',
      'id',
      true,
    );
    const existingIds = new Set(existingProducts.map((product) => String(product.id)));
    const productKey = (product) => [
      String(product.nombre ?? '').trim().toLocaleLowerCase('es-MX'),
      String(product.categoria ?? '').trim().toLocaleLowerCase('es-MX'),
      String(product.genero ?? '').trim().toLocaleLowerCase('es-MX'),
    ].join('|');
    const existingKeys = new Set(existingProducts.map(productKey));
    const missingProducts = [];
    for (const product of DEMO_PRODUCTS) {
      const key = productKey(product);
      if (existingIds.has(product.id) || existingKeys.has(key)) continue;
      missingProducts.push(product);
      existingIds.add(product.id);
      existingKeys.add(key);
    }
    if (!missingProducts.length) {
      showFeedback('Las 70 prendas del catálogo base ya están registradas.');
      return;
    }

    const { error } = await supabase.from('productos').insert(missingProducts);
    if (error) throw error;
    showFeedback(`Se añadieron ${missingProducts.length} prendas; las existentes se conservaron.`);
    window.dispatchEvent(new CustomEvent('amg:products-updated'));
    scheduleReload();
  } catch (error) {
    console.error('No se pudo importar el catálogo base.', error);
    showFeedback(`No se pudo importar el catálogo. Aplica el esquema SQL y revisa RLS. ${error.message ?? ''}`, true);
  } finally {
    seedProductsButton.disabled = false;
  }
}

window.addEventListener('amg:auth-state', (event) => {
  const { profile, ready } = event.detail ?? {};
  if (!ready) return;

  const authorized = Boolean(
    supabase
    && profile?.rol === 'admin'
    && String(profile.email ?? '').trim().toLowerCase() === ADMIN_EMAIL,
  );
  const nextAdminId = authorized ? String(profile.id) : null;
  adminToggle.hidden = !authorized;

  if (nextAdminId === activeAdminId) return;
  activeAdminId = nextAdminId;
  loadRequest += 1;
  if (channel) {
    void supabase.removeChannel(channel);
    channel = null;
  }

  if (!authorized) {
    adminPanel.hidden = true;
    adminToggle.setAttribute('aria-expanded', 'false');
    clearAdminData();
    showFeedback('');
    return;
  }

  subscribeToChanges();
  void loadDashboard();
});
