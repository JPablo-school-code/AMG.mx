import { supabase } from './supabaseClient.js';

const LOGISTICS_ROLES = new Set(['colaborador', 'distribuidor']);
const SHIPPING_STATES = [
  ['pendiente_preparacion', 'Pendiente de preparación'],
  ['preparado', 'Preparado'],
  ['enviado', 'Enviado'],
  ['en_transito', 'En tránsito'],
  ['entregado', 'Entregado'],
];
const panelToggle = document.querySelector('#logistics-panel-toggle');
const panel = document.querySelector('#logistics-panel');
const closeButton = document.querySelector('#logistics-panel-close');
const feedback = document.querySelector('#logistics-panel-feedback');
const shipmentsList = document.querySelector('#logistics-shipments-list');
const batchesList = document.querySelector('#logistics-batches-list');
const inventoryHistoryList = document.querySelector('#logistics-inventory-history-list');
const lossesList = document.querySelector('#logistics-losses-list');
const notesList = document.querySelector('#logistics-notes-list');
const batchForm = document.querySelector('#logistics-batch-form');
const lossForm = document.querySelector('#logistics-loss-form');
const noteForm = document.querySelector('#logistics-note-form');
const batchProductSelect = document.querySelector('#logistics-batch-product');
const lossLotSelect = document.querySelector('#logistics-loss-lot');
const dateFormatter = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

let activeProfile = null;
let channel = null;
let loadRequest = 0;
let reloadTimer = 0;

function makeElement(tag, className = '', text) {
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

function profileCanUseLogistics(profile) {
  if (profile?.rol === 'admin') {
    return String(profile.email ?? '').trim().toLowerCase() === 'amgadmin@gmail.com';
  }
  return LOGISTICS_ROLES.has(profile?.rol);
}

async function fetchAll(table, columns, orderColumn, ascending = false) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order(orderColumn, { ascending })
      .range(offset, offset + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}

function setActiveTab(tabName) {
  document.querySelectorAll('[data-logistics-tab]').forEach((tab) => {
    const active = tab.dataset.logisticsTab === tabName;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('[data-logistics-panel]').forEach((section) => {
    section.hidden = section.dataset.logisticsPanel !== tabName;
  });
}

function renderShipments(shipments) {
  if (!shipments.length) {
    shipmentsList.replaceChildren(makeElement(
      'p',
      'admin-empty-state',
      'No hay envíos pendientes de preparación.',
    ));
    return;
  }

  shipmentsList.replaceChildren(...shipments.map((shipment) => {
    const card = makeElement('article', 'admin-record-card logistics-shipment-card');
    const heading = makeElement('div', 'admin-record-heading');
    heading.append(
      makeElement('h4', '', `Orden ${shipment.id}`),
      makeElement('time', '', formatDate(shipment.fecha)),
    );
    const items = makeElement('ul', 'admin-record-items');
    for (const item of Array.isArray(shipment.articulos) ? shipment.articulos : []) {
      items.append(makeElement(
        'li',
        '',
        `${item.nombre} · Talla ${item.talla} · ${item.cantidad} pza${Number(item.cantidad) === 1 ? '' : 's'}`,
      ));
    }

    const form = makeElement('form', 'logistics-shipping-form');
    const statusLabel = makeElement('label', '', 'Estado del envío');
    const statusSelect = makeElement('select', 'logistics-status-select');
    statusSelect.name = 'estadoEnvio';
    statusSelect.required = true;
    const currentStateIndex = SHIPPING_STATES.findIndex(([value]) => value === shipment.estado_envio);
    const allowedStates = SHIPPING_STATES.slice(
      Math.max(0, currentStateIndex),
      Math.min(SHIPPING_STATES.length, currentStateIndex + 2),
    );
    for (const [value, label] of allowedStates) {
      const option = new Option(label, value, false, value === shipment.estado_envio);
      statusSelect.append(option);
    }
    statusLabel.append(statusSelect);

    const carrierLabel = makeElement('label', '', 'Paquetería');
    const carrierInput = makeElement('input', 'logistics-tracking-input');
    carrierInput.type = 'text';
    carrierInput.name = 'transportista';
    carrierInput.maxLength = 100;
    carrierInput.value = shipment.transportista ?? '';
    carrierLabel.append(carrierInput);

    const trackingLabel = makeElement('label', '', 'Número de guía');
    const trackingInput = makeElement('input', 'logistics-tracking-input');
    trackingInput.type = 'text';
    trackingInput.name = 'guiaEnvio';
    trackingInput.maxLength = 120;
    trackingInput.value = shipment.guia_envio ?? '';
    trackingLabel.append(trackingInput);

    const saveButton = makeElement('button', 'admin-primary-button', 'Guardar estado');
    saveButton.type = 'submit';
    form.append(statusLabel, carrierLabel, trackingLabel, saveButton);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void updateShipment(shipment, statusSelect.value, trackingInput.value, carrierInput.value, saveButton);
    });

    card.append(
      heading,
      makeElement('p', 'admin-record-meta', `Estado de la orden: ${shipment.estado}`),
      items,
      form,
    );
    return card;
  }));
}

async function updateShipment(shipment, state, trackingCode, carrier, button) {
  button.disabled = true;
  try {
    const { error } = await supabase.rpc('update_amg_shipping_status', {
      p_orden_id: shipment.id,
      p_estado_envio: state,
      p_guia_envio: trackingCode,
      p_transportista: carrier,
    });
    if (error) throw error;
    showFeedback('Estado de envío actualizado.');
    scheduleReload();
  } catch (error) {
    console.error('No se pudo actualizar el estado del envío.', error);
    showFeedback(`No se pudo actualizar el envío. ${error.message ?? ''}`, true);
    button.disabled = false;
  }
}

function renderProductsAndLots(products, lots) {
  const productOptions = products.map((product) => new Option(
    `${product.nombre} · ${product.stock} disponibles`,
    product.id,
  ));
  batchProductSelect.replaceChildren(
    new Option(products.length ? 'Selecciona una prenda' : 'No hay productos disponibles', ''),
    ...productOptions,
  );
  batchProductSelect.disabled = products.length === 0;

  const productById = new Map(products.map((product) => [String(product.id), product]));
  const availableLots = lots.filter((lot) => Number(lot.stock_disponible) > 0);
  lossLotSelect.replaceChildren(
    new Option(availableLots.length ? 'Selecciona un lote' : 'No hay existencias disponibles', ''),
    ...availableLots.map((lot) => {
      const productName = productById.get(String(lot.producto_id))?.nombre ?? lot.producto_id;
      return new Option(
        `${productName} · ${lot.codigo_lote} · ${lot.stock_disponible} disponibles`,
        lot.id,
      );
    }),
  );
  lossLotSelect.disabled = availableLots.length === 0;

  if (!lots.length) {
    batchesList.replaceChildren(makeElement(
      'p',
      'admin-empty-state',
      'Todavía no hay lotes registrados.',
    ));
    return;
  }

  batchesList.replaceChildren(...lots.map((lot) => {
    const productName = productById.get(String(lot.producto_id))?.nombre ?? lot.producto_id;
    const card = makeElement('article', 'admin-record-card logistics-batch-card');
    card.append(
      makeElement('h4', '', productName),
      makeElement(
        'p',
        'admin-record-meta',
        `Lote ${lot.codigo_lote} · ${lot.stock_disponible} disponibles de ${lot.cantidad_inicial} recibidas`,
      ),
      makeElement('time', '', formatDate(lot.created_at)),
    );
    return card;
  }));
}

function renderLosses(losses) {
  if (!losses.length) {
    lossesList.replaceChildren(makeElement(
      'p',
      'admin-empty-state',
      'No hay mermas registradas.',
    ));
    return;
  }
  lossesList.replaceChildren(...losses.map((loss) => {
    const card = makeElement('article', 'admin-record-card');
    card.append(
      makeElement('h4', '', loss.producto_nombre),
      makeElement('p', 'admin-record-meta', `${loss.cantidad} piezas · ${loss.motivo}`),
      makeElement('p', 'admin-record-meta', `Lote ${loss.codigo_lote} · ${loss.colaborador_email}`),
      makeElement('time', '', formatDate(loss.created_at)),
    );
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
  inventoryHistoryList.replaceChildren(...movements.slice(0, 100).map((movement) => {
    const card = makeElement('article', 'admin-inventory-movement');
    const heading = makeElement('div', 'admin-record-heading');
    heading.append(
      makeElement('h4', '', movement.producto_nombre),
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

function renderNotes(notes) {
  if (!notes.length) {
    notesList.replaceChildren(makeElement('p', 'admin-empty-state', 'No hay notas de almacén.'));
    return;
  }
  notesList.replaceChildren(...notes.map((note) => {
    const card = makeElement('article', 'admin-record-card logistics-note-card');
    const heading = makeElement('div', 'admin-record-heading');
    heading.append(
      makeElement('h4', '', note.asunto),
      makeElement('time', '', formatDate(note.created_at)),
    );
    card.append(
      heading,
      makeElement('p', 'admin-support-body', note.mensaje),
      makeElement(
        'p',
        'admin-record-meta',
        `${note.leido ? 'Leída' : 'Pendiente de lectura'} · ${note.colaborador_email}`,
      ),
    );
    if (!note.leido) {
      const readButton = makeElement('button', 'text-button', 'Marcar como leída');
      readButton.type = 'button';
      readButton.addEventListener('click', () => {
        void markNoteRead(note, readButton);
      });
      card.append(readButton);
    }
    return card;
  }));
}

async function markNoteRead(note, button) {
  button.disabled = true;
  try {
    const { data, error } = await supabase
      .from('notas_almacen')
      .update({ leido: true })
      .eq('id', note.id)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('No se encontró la nota.');
    showFeedback('La nota quedó marcada como leída.');
    scheduleReload();
  } catch (error) {
    console.error('No se pudo actualizar la nota de almacén.', error);
    showFeedback(`No se pudo actualizar la nota. ${error.message ?? ''}`, true);
    button.disabled = false;
  }
}

async function loadPanel() {
  if (!activeProfile || !supabase || !profileCanUseLogistics(activeProfile)) return;
  const request = ++loadRequest;
  showFeedback('Sincronizando logística…');
  try {
    const [shipmentsResult, products, lots, losses, notes, movements] = await Promise.all([
      supabase.rpc('get_amg_logistics_shipments'),
      fetchAll('productos', 'id,nombre,stock', 'nombre', true),
      fetchAll('lotes_inventario', 'id,producto_id,codigo_lote,cantidad_inicial,stock_disponible,created_at', 'created_at', true),
      fetchAll('mermas_inventario', 'id,producto_id,producto_nombre,lote_id,codigo_lote,cantidad,motivo,colaborador_email,created_at', 'created_at'),
      fetchAll('notas_almacen', 'id,asunto,mensaje,colaborador_email,leido,created_at', 'created_at'),
      fetchAll('historial_inventario', 'id,producto_id,producto_nombre,accion,cantidad_cambio,usuario_email,created_at', 'created_at'),
    ]);
    if (shipmentsResult.error) throw shipmentsResult.error;
    if (request !== loadRequest || !activeProfile) return;
    renderShipments(shipmentsResult.data ?? []);
    renderProductsAndLots(products, lots);
    renderLosses(losses);
    renderNotes(notes);
    renderInventoryHistory(movements);
    showFeedback('Logística sincronizada.');
  } catch (error) {
    if (request !== loadRequest) return;
    console.error('No se pudo cargar el panel de logística.', error);
    showFeedback(`No se pudieron cargar los datos logísticos. ${error.message ?? ''}`, true);
  }
}

function scheduleReload() {
  window.clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => {
    void loadPanel();
  }, 200);
}

function clearPanel() {
  shipmentsList.replaceChildren();
  batchesList.replaceChildren();
  inventoryHistoryList.replaceChildren();
  lossesList.replaceChildren();
  notesList.replaceChildren();
  batchProductSelect.replaceChildren(new Option('Inicia sesión para consultar productos', ''));
  lossLotSelect.replaceChildren(new Option('Inicia sesión para consultar lotes', ''));
  batchForm.reset();
  lossForm.reset();
  noteForm.reset();
}

function closePanel() {
  panel.hidden = true;
  panelToggle.setAttribute('aria-expanded', 'false');
}

panelToggle.addEventListener('click', () => {
  const isOpening = panel.hidden;
  panel.hidden = !isOpening;
  panelToggle.setAttribute('aria-expanded', String(isOpening));
  if (isOpening) {
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    void loadPanel();
  }
});

closeButton.addEventListener('click', closePanel);

document.querySelectorAll('[data-logistics-tab]').forEach((tab) => {
  tab.addEventListener('click', () => setActiveTab(tab.dataset.logisticsTab));
});

batchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void receiveBatch(event.currentTarget);
});

async function receiveBatch(form) {
  const formData = new FormData(form);
  const quantity = Number(formData.get('cantidad'));
  const productId = String(formData.get('productoId') ?? '');
  if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
    showFeedback('Selecciona una prenda e indica una cantidad válida.', true);
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await supabase.rpc('receive_amg_inventory_batch', {
      p_producto_id: productId,
      p_codigo_lote: String(formData.get('codigoLote') ?? '').trim(),
      p_cantidad: quantity,
    });
    if (error) throw error;
    form.reset();
    showFeedback('Lote recibido y stock actualizado.');
    window.dispatchEvent(new CustomEvent('amg:products-updated'));
    scheduleReload();
  } catch (error) {
    console.error('No se pudo registrar la entrada del lote.', error);
    showFeedback(`No se pudo registrar el lote. ${error.message ?? ''}`, true);
  } finally {
    button.disabled = false;
  }
}

lossForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void registerLoss(event.currentTarget);
});

async function registerLoss(form) {
  const formData = new FormData(form);
  const quantity = Number(formData.get('cantidad'));
  const lotId = String(formData.get('loteId') ?? '');
  const reason = String(formData.get('motivo') ?? '').trim();
  if (!lotId || !Number.isInteger(quantity) || quantity <= 0 || !reason) {
    showFeedback('Selecciona un lote e indica una cantidad y motivo válidos.', true);
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await supabase.rpc('register_amg_inventory_loss', {
      p_lote_id: lotId,
      p_cantidad: quantity,
      p_motivo: reason,
    });
    if (error) throw error;
    form.reset();
    showFeedback('Merma registrada; el lote y el stock fueron actualizados.');
    window.dispatchEvent(new CustomEvent('amg:products-updated'));
    scheduleReload();
  } catch (error) {
    console.error('No se pudo registrar la merma.', error);
    showFeedback(`No se pudo registrar la merma. ${error.message ?? ''}`, true);
  } finally {
    button.disabled = false;
  }
}

noteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void createNote(event.currentTarget);
});

async function createNote(form) {
  const formData = new FormData(form);
  const asunto = String(formData.get('asunto') ?? '').trim();
  const mensaje = String(formData.get('mensaje') ?? '').trim();
  const email = String(activeProfile?.email ?? '').trim();
  if (!asunto || !mensaje || !email) {
    showFeedback('Completa el asunto y el mensaje con una cuenta verificada.', true);
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await supabase.from('notas_almacen').insert({
      asunto,
      mensaje,
      colaborador_email: email,
    });
    if (error) throw error;
    form.reset();
    showFeedback('Nota guardada para el equipo de almacén.');
    scheduleReload();
  } catch (error) {
    console.error('No se pudo guardar la nota de almacén.', error);
    showFeedback(`No se pudo guardar la nota. ${error.message ?? ''}`, true);
  } finally {
    button.disabled = false;
  }
}

window.addEventListener('amg:auth-state', (event) => {
  const { profile, ready } = event.detail ?? {};
  if (!ready) return;
  const authorized = Boolean(supabase && profileCanUseLogistics(profile));
  const previousProfileId = activeProfile?.id ?? null;
  const nextProfileId = authorized ? String(profile.id) : null;
  panelToggle.hidden = !authorized;

  if (
    nextProfileId === previousProfileId
    && activeProfile?.rol === profile?.rol
    && String(activeProfile?.email ?? '').toLowerCase() === String(profile?.email ?? '').toLowerCase()
  ) return;
  activeProfile = authorized ? profile : null;
  loadRequest += 1;
  if (channel) {
    void supabase.removeChannel(channel);
    channel = null;
  }

  if (!authorized) {
    closePanel();
    clearPanel();
    showFeedback('');
    return;
  }

  setActiveTab('shipments');
  if (LOGISTICS_ROLES.has(profile.rol)) {
    panel.hidden = false;
    panelToggle.setAttribute('aria-expanded', 'true');
  }

  channel = supabase
    .channel(`amg-logistics-${nextProfileId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, () => {
      window.dispatchEvent(new CustomEvent('amg:products-updated'));
      scheduleReload();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lotes_inventario' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mermas_inventario' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notas_almacen' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'historial_envios' }, scheduleReload)
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error(`El canal logístico terminó con estado ${status}.`);
        showFeedback('No se pudo mantener la actualización en tiempo real.', true);
      }
    });

  if (panel.hidden === false) void loadPanel();
});
