import { favoritosCarrito } from './favoritosCarrito.js';
import { supabase } from './supabaseClient.js';
import {
  getCurrentProfile,
  openAuthDialog,
  requireAuthenticatedUser,
} from './auth.js';

const checkoutDialog = document.querySelector('#checkout-dialog');
const checkoutCloseButton = document.querySelector('#checkout-close');
const checkoutForm = document.querySelector('#checkout-form');
const checkoutName = document.querySelector('#checkout-name');
const checkoutEmail = document.querySelector('#checkout-email');
const cardNumber = document.querySelector('#checkout-card-number');
const cardCvv = document.querySelector('#checkout-cvv');
const cardFeedback = document.querySelector('#checkout-card-feedback');
const checkoutPayButton = document.querySelector('#checkout-pay');
const checkoutRefundTerms = document.querySelector('#checkout-refund-terms');
const checkoutFeedback = document.querySelector('#checkout-feedback');
const checkoutSummary = document.querySelector('#checkout-summary');
const historyToggle = document.querySelector('#purchase-history-toggle');
const historyPanel = document.querySelector('#customer-purchase-history');
const historyCloseButton = document.querySelector('#purchase-history-close');
const historyList = document.querySelector('#purchase-history-list');
const accountFeedback = document.querySelector('#account-feedback');
const CONTACT_REQUIRED_MESSAGE = 'Inicia sesión para finalizar tu compra.';
const currencyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});
const dateFormatter = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const mexicoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const ORDER_STATUS_LABELS = {
  pagada: ['Pagada', 'purchase-history-badge--paid'],
  reembolsada: ['Reembolsada', 'purchase-history-badge--refunded'],
  reembolso_denegado: ['Reembolso denegado', 'purchase-history-badge--denied'],
  reembolso_solicitado: ['Reembolso solicitado', 'purchase-history-badge--pending'],
  migrada_local: ['Compra anterior', 'purchase-history-badge--neutral'],
};
const SHIPPING_STATUS_LABELS = {
  pendiente_preparacion: ['Pendiente de preparación', 'purchase-history-badge--awaiting'],
  preparado: ['Preparado', 'purchase-history-badge--prepared'],
  enviado: ['Enviado', 'purchase-history-badge--shipped'],
  en_transito: ['En tránsito', 'purchase-history-badge--transit'],
  entregado: ['Entregado', 'purchase-history-badge--delivered'],
};

let checkoutItems = [];
let checkoutTotal = 0;
let isProcessing = false;
let activeProfileId = null;
let purchaseHistoryRequest = 0;
let ordersChannel = null;

function makeElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function readableStatus(status, labels, fallback) {
  const mappedStatus = labels[status];
  if (mappedStatus) return mappedStatus;
  if (!status) return [fallback, 'purchase-history-badge--neutral'];
  const text = status
    .split('_')
    .map((word) => `${word.charAt(0).toLocaleUpperCase('es-MX')}${word.slice(1)}`)
    .join(' ');
  return [text, 'purchase-history-badge--neutral'];
}

function createStatusBadge(prefix, status, labels, fallback) {
  const [label, className] = readableStatus(status, labels, fallback);
  return makeElement('span', `purchase-history-badge ${className}`, `${prefix} · ${label}`);
}

function isValidCardNumber(value) {
  if (!/^[\d\s-]+$/.test(value.trim())) return false;
  const digits = value.replace(/\D/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;

  let sum = 0;
  for (let index = digits.length - 1, position = 0; index >= 0; index -= 1, position += 1) {
    let digit = Number(digits[index]);
    if (position % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function validateOrderItems(items) {
  return Array.isArray(items)
    && items.length > 0
    && items.every((item) => (
      typeof item?.nombre === 'string'
      && item.nombre.trim()
      && String(item.productoId ?? '').trim()
      && String(item.talla ?? '').trim()
      && Number.isInteger(item.cantidad)
      && item.cantidad > 0
      && Number.isFinite(item.precioUnitario)
      && item.precioUnitario > 0
      && typeof item.esAMedida === 'boolean'
      && typeof item.liquidacionFinal === 'boolean'
    ));
}

function mexicoCivilDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return Number.NaN;
  const parts = Object.fromEntries(
    mexicoDateFormatter.formatToParts(date).map(({ type, value: part }) => [type, part]),
  );
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
}

function isRefundWindowOpen(purchase) {
  if (purchase.estado !== 'pagada') return false;
  if ((purchase.articulos ?? []).some((item) => item.esAMedida || item.liquidacionFinal)) return false;
  const elapsedDays = (mexicoCivilDay(Date.now()) - mexicoCivilDay(purchase.fecha)) / 86_400_000;
  return Number.isFinite(elapsedDays) && elapsedDays >= 0 && elapsedDays <= 15;
}

function showCheckoutFeedback(message, isError = false) {
  checkoutFeedback.textContent = message;
  checkoutFeedback.hidden = !message;
  checkoutFeedback.classList.toggle('is-error', isError);
}

function renderCheckoutSummary() {
  const itemList = makeElement('ul', 'checkout-summary-items');
  for (const item of checkoutItems) {
    const row = makeElement('li', 'checkout-summary-item');
    row.append(
      makeElement(
        'span',
        '',
        `${item.nombre} · Talla ${item.talla} · ${item.cantidad} × ${currencyFormatter.format(item.precioUnitario)}`,
      ),
      makeElement('strong', '', currencyFormatter.format(item.cantidad * item.precioUnitario)),
    );
    itemList.append(row);
  }

  const totalRow = makeElement('p', 'checkout-summary-total');
  totalRow.append(
    makeElement('span', '', 'Total'),
    makeElement('strong', '', currencyFormatter.format(checkoutTotal)),
  );
  checkoutSummary.replaceChildren(itemList, totalRow);
}

function updatePayButton() {
  const cardIsValid = isValidCardNumber(cardNumber.value);
  const cvvIsValid = /^\d{3,4}$/.test(cardCvv.value);
  const nameIsValid = Boolean(checkoutName.value.trim());
  const emailIsValid = checkoutEmail.validity.valid && Boolean(checkoutEmail.value.trim());
  const itemsAreValid = validateOrderItems(checkoutItems) && checkoutTotal > 0;
  const termsAreAccepted = checkoutRefundTerms.checked;

  cardFeedback.textContent = cardNumber.value && !cardIsValid
    ? 'Revisa el número de tarjeta para continuar.'
    : '';
  cardFeedback.hidden = !cardFeedback.textContent;
  checkoutPayButton.disabled =
    isProcessing
    || !nameIsValid
    || !emailIsValid
    || !cardIsValid
    || !cvvIsValid
    || !itemsAreValid
    || !termsAreAccepted;
}

function openCheckout(event) {
  const items = event.detail?.items;
  if (!requireAuthenticatedUser(CONTACT_REQUIRED_MESSAGE)) return;
  const profile = getCurrentProfile();
  const profileEmail = String(profile?.email ?? '').trim();

  if (!profile?.id || !profileEmail) {
    openAuthDialog('No pudimos cargar los datos de tu cuenta. Vuelve a iniciar sesión e inténtalo de nuevo.');
    return;
  }
  if (!validateOrderItems(items)) {
    if (accountFeedback) {
      accountFeedback.textContent = 'No se pudo preparar el resumen de compra. Actualiza el carrito e inténtalo de nuevo.';
      accountFeedback.hidden = false;
      accountFeedback.classList.add('is-error');
    }
    return;
  }

  checkoutItems = items.map((item) => ({ ...item }));
  checkoutTotal = checkoutItems.reduce(
    (total, item) => total + (item.cantidad * item.precioUnitario),
    0,
  );
  checkoutForm.reset();
  checkoutName.value = String(profile.nombre ?? '').trim();
  checkoutEmail.value = profileEmail;
  showCheckoutFeedback('');
  cardFeedback.hidden = true;
  isProcessing = false;
  checkoutPayButton.textContent = 'Pagar';
  renderCheckoutSummary();
  updatePayButton();
  if (!checkoutDialog.open) checkoutDialog.showModal();
  checkoutName.focus();
}

function hidePurchaseHistory() {
  purchaseHistoryRequest += 1;
  historyToggle.hidden = true;
  historyToggle.setAttribute('aria-expanded', 'false');
  historyPanel.hidden = true;
  historyList.replaceChildren();
}

async function renderPurchaseHistory(profileId) {
  const request = ++purchaseHistoryRequest;
  if (!profileId) {
    historyToggle.hidden = true;
    historyToggle.setAttribute('aria-expanded', 'false');
    historyPanel.hidden = true;
    historyList.replaceChildren();
    return;
  }

  let purchases;
  try {
    purchases = await favoritosCarrito.getPurchaseHistory(profileId);
  } catch (error) {
    console.error('No se pudo cargar el historial de compras.', error);
    if (request !== purchaseHistoryRequest) return;
    hidePurchaseHistory();
    if (accountFeedback) {
      accountFeedback.textContent = 'No se pudo cargar tu historial de compras.';
      accountFeedback.hidden = false;
      accountFeedback.classList.add('is-error');
    }
    return;
  }

  if (request !== purchaseHistoryRequest || String(profileId) !== String(activeProfileId)) return;
  if (!purchases.length) {
    historyToggle.hidden = true;
    historyToggle.setAttribute('aria-expanded', 'false');
    historyPanel.hidden = true;
    historyList.replaceChildren();
    return;
  }

  historyToggle.hidden = false;
  historyList.replaceChildren(
    ...purchases.map((purchase) => {
      const card = makeElement('article', 'purchase-history-order');
      const heading = makeElement('div', 'purchase-history-order-heading');
      const date = new Date(purchase.fecha);
      heading.append(
        makeElement('h3', '', `Orden ${purchase.id}`),
        makeElement(
          'time',
          '',
          Number.isNaN(date.valueOf()) ? 'Fecha no disponible' : dateFormatter.format(date),
        ),
      );
      const badges = makeElement('div', 'purchase-history-badges');
      badges.append(
        createStatusBadge(
          'Pedido/pago',
          purchase.estado,
          ORDER_STATUS_LABELS,
          'Sin información',
        ),
        createStatusBadge(
          'Seguimiento',
          purchase.estadoEnvio,
          SHIPPING_STATUS_LABELS,
          'Seguimiento no disponible',
        ),
      );
      const carrier = String(purchase.transportista ?? '').trim();
      const trackingCode = String(purchase.guiaEnvio ?? '').trim();
      let trackingDetails = null;
      if (carrier || trackingCode) {
        const shipmentLabel = readableStatus(
          purchase.estadoEnvio,
          SHIPPING_STATUS_LABELS,
          'Seguimiento no disponible',
        )[0];
        const trackingParts = [
          `Envío: ${shipmentLabel}`,
          carrier ? `Paquetería: ${carrier}` : '',
          trackingCode ? `Guía: ${trackingCode}` : '',
        ].filter(Boolean);
        trackingDetails = makeElement(
          'p',
          'purchase-history-tracking',
          trackingParts.join(' · '),
        );
      }
      const items = makeElement('ul', 'purchase-history-items');
      for (const item of purchase.articulos ?? []) {
        items.append(makeElement(
          'li',
          '',
          `${item.nombre} · ${item.talla} · ${item.cantidad} pza${item.cantidad === 1 ? '' : 's'}`,
        ));
      }
      const total = makeElement('p', 'purchase-history-total');
      total.append(
        makeElement('span', '', 'Total'),
        makeElement('strong', '', currencyFormatter.format(purchase.total)),
      );
      card.append(heading, badges);
      if (trackingDetails) card.append(trackingDetails);
      card.append(items, total);
      if (isRefundWindowOpen(purchase)) {
        const refundButton = makeElement('button', 'text-button purchase-refund-button', 'Solicitar reembolso');
        refundButton.type = 'button';
        refundButton.addEventListener('click', () => {
          window.dispatchEvent(new CustomEvent('amg:refund-request', {
            detail: { orderId: purchase.id },
          }));
        });
        card.append(refundButton);
      }
      return card;
    }),
  );
}

async function submitCheckout(event) {
  event.preventDefault();
  updatePayButton();
  if (checkoutPayButton.disabled) return;

  if (!requireAuthenticatedUser(CONTACT_REQUIRED_MESSAGE)) {
    checkoutDialog.close();
    return;
  }

  const profile = getCurrentProfile();
  const profileEmail = String(profile?.email ?? '').trim();
  if (!profile?.id || !profileEmail) {
    showCheckoutFeedback('No pudimos verificar los datos de tu cuenta. Inicia sesión de nuevo.', true);
    return;
  }
  checkoutEmail.value = profileEmail;
  updatePayButton();
  if (checkoutPayButton.disabled) return;

  if (!checkoutRefundTerms.checked) {
    showCheckoutFeedback('Acepta las condiciones de compra y reembolso para continuar.', true);
    checkoutRefundTerms.focus();
    return;
  }

  const order = {
    id: `AMG-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    fecha: new Date().toISOString(),
    clienteId: profile.id,
    clienteNombre: checkoutName.value.trim(),
    correo: profileEmail,
    articulos: checkoutItems.map((item) => ({
      ...item,
      subtotal: item.cantidad * item.precioUnitario,
    })),
    total: checkoutTotal,
    estado: 'pagada',
    metodoPago: 'simulado',
  };

  isProcessing = true;
  checkoutPayButton.disabled = true;
  checkoutPayButton.textContent = 'Procesando…';
  showCheckoutFeedback('');

  let completedOrder;
  try {
    await new Promise((resolve) => window.setTimeout(resolve, 600));
    completedOrder = await favoritosCarrito.completePurchase(
      order,
      checkoutRefundTerms.checked,
    );
  } catch (error) {
    console.error('No se pudo completar la compra simulada.', error);
    showCheckoutFeedback(
      `No se pudo completar la compra. ${error.message ?? 'Inténtalo de nuevo.'}`,
      true,
    );
    isProcessing = false;
    checkoutPayButton.textContent = 'Pagar';
    updatePayButton();
    return;
  }

  isProcessing = false;
  checkoutDialog.close();
  checkoutForm.reset();
  window.dispatchEvent(new CustomEvent('amg:purchase-complete', {
    detail: { order: completedOrder },
  }));
  window.dispatchEvent(new CustomEvent('amg:toast', {
    detail: { message: '¡El pago se ha realizado con éxito!' },
  }));
}

window.addEventListener('amg:checkout-open', openCheckout);

window.addEventListener('amg:auth-state', (event) => {
  const { profile, ready } = event.detail ?? {};
  if (!ready) return;
  const nextProfileId = profile?.id ?? null;
  const profileChanged = nextProfileId !== activeProfileId;
  if (profileChanged) {
    if (ordersChannel) {
      void supabase.removeChannel(ordersChannel);
      ordersChannel = null;
    }
    historyPanel.hidden = true;
    historyToggle.setAttribute('aria-expanded', 'false');
    if (checkoutDialog.open && !isProcessing) {
      checkoutDialog.close();
      checkoutForm.reset();
    }
  }
  activeProfileId = nextProfileId;
  if (profileChanged && activeProfileId && supabase) {
    ordersChannel = supabase
      .channel(`amg-customer-orders-${activeProfileId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ordenes',
          filter: `usuario_id=eq.${activeProfileId}`,
        },
        () => {
          void renderPurchaseHistory(activeProfileId);
        },
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error(`El canal del historial de compras terminó con estado ${status}.`);
        }
      });
  }
  renderPurchaseHistory(activeProfileId);
});

window.addEventListener('amg:purchase-complete', (event) => {
  const purchaseUserId = event.detail?.order?.clienteId;
  if (purchaseUserId && String(purchaseUserId) === String(activeProfileId)) {
    void renderPurchaseHistory(activeProfileId);
  }
});

window.addEventListener('amg:sales-updated', (event) => {
  const updatedUserId = event.detail?.userId;
  if (updatedUserId && String(updatedUserId) === String(activeProfileId)) {
    void renderPurchaseHistory(activeProfileId);
  }
});

window.addEventListener('amg:purchase-history-refresh', () => {
  if (activeProfileId) void renderPurchaseHistory(activeProfileId);
});

checkoutForm.addEventListener('input', updatePayButton);
checkoutForm.addEventListener('change', updatePayButton);
checkoutRefundTerms.addEventListener('change', updatePayButton);
checkoutForm.addEventListener('submit', (event) => {
  void submitCheckout(event);
});
checkoutCloseButton.addEventListener('click', () => {
  if (!isProcessing) checkoutDialog.close();
});
checkoutDialog.addEventListener('cancel', (event) => {
  if (isProcessing) event.preventDefault();
});
checkoutDialog.addEventListener('close', () => {
  cardNumber.value = '';
  cardCvv.value = '';
  updatePayButton();
});
historyToggle.addEventListener('click', () => {
  const isOpening = historyPanel.hidden;
  historyPanel.hidden = !isOpening;
  historyToggle.setAttribute('aria-expanded', String(isOpening));
});
historyCloseButton.addEventListener('click', () => {
  historyPanel.hidden = true;
  historyToggle.setAttribute('aria-expanded', 'false');
});
