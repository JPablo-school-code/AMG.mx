import { supabase } from './supabaseClient.js';
import { favoritosCarrito } from './favoritosCarrito.js';
import {
  getCurrentProfile,
  openAuthDialog,
  requireAuthenticatedUser,
} from './auth.js';

const toggleButton = document.querySelector('#assistant-toggle');
const panel = document.querySelector('#assistant-panel');
const closeButton = document.querySelector('#assistant-close');
const form = document.querySelector('#assistant-form');
const input = document.querySelector('#assistant-input');
const messages = document.querySelector('#assistant-messages');
const suggestions = panel?.querySelector('.assistant-suggestions');
const contactOpenButton = document.querySelector('#contact-open');
const contactDialog = document.querySelector('#contact-dialog');
const contactCloseButton = document.querySelector('#contact-close');
const contactForm = document.querySelector('#contact-form');
const contactName = document.querySelector('#contact-name');
const contactEmail = document.querySelector('#contact-email');
const contactFeedback = document.querySelector('#contact-feedback');
const contactRequestType = document.querySelector('#contact-request-type');
const refundRequestFields = document.querySelector('#refund-request-fields');
const refundOrderSelect = document.querySelector('#contact-refund-order');
const refundConfirmation = document.querySelector('#contact-refund-confirmation');
const CONTACT_STORAGE_KEY = 'amg_mensajes_admin';
const CONTACT_AUTH_MESSAGE = 'Inicia sesión para poder enviarnos un mensaje directo';
const mexicoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const faq = [
  {
    question: '¿Cómo funciona el módulo de Favoritos?',
    message:
      'Guarda las prendas que te interesan con el icono de corazón en una tarjeta o en su detalle. Puedes consultar tu selección con el botón Favoritos del encabezado. Si inicias sesión, se sincroniza con tu cuenta; si no, se conserva en este dispositivo.',
    action: { href: '#catalogo', label: 'Explorar prendas' },
  },
  {
    question: '¿Cómo funciona el sistema de tallas tradicional?',
    message:
      'Las tallas tradicionales son estándares de prenda: Chica (S), Mediana (M), Grande (L) y Extragrande (XL). Elige la que prefieras en el selector de cada producto. Estas letras no se calculan a partir de tus medidas corporales.',
    action: { href: '#catalogo', label: 'Ver catálogo' },
  },
  {
    question: '¿Qué es y cómo funciona el Probador en 3D?',
    message:
      'El Probador Virtual 3D es una herramienta distinta a las tallas estándar: ajusta altura, pecho, cintura y cadera en centímetros para adaptar el maniquí y obtener una recomendación orientativa. No sustituye la selección S, M, L o XL de cada prenda.',
    action: { href: '#probador', label: 'Abrir Probador 3D' },
  },
  {
    question: '¿Cómo inicio sesión o creo una cuenta?',
    message:
      'Pulsa “Iniciar sesión” en el encabezado. En la ventana puedes entrar con tu correo y contraseña o elegir “Crear cuenta” para registrarte. Al iniciar sesión, Favoritos y Carrito pueden asociarse a tu cuenta.',
    action: { href: '#auth-open', label: 'Ir a Iniciar sesión' },
  },
];

const replyRules = [
  {
    pattern: /\b(favorito|favoritos|corazon|guardar prendas)\b/,
    faqIndex: 0,
  },
  {
    pattern: /\b(talla tradicional|sistema de tallas|tallas estandar|chica|mediana|extragrande)\b/,
    faqIndex: 1,
  },
  {
    pattern: /\b(probador|maniqui|3d|medidas corporales)\b/,
    faqIndex: 2,
  },
  {
    pattern: /\b(iniciar sesion|crear cuenta|registr|acceso|contraseña)\b/,
    faqIndex: 3,
  },
  {
    pattern: /\b(talla|tallas|medida|medidas|ajuste|size)\b/,
    faqIndex: 1,
  },
  {
    pattern: /\b(envio|envios|entrega|entregas|paquete)\b/,
    message:
      'Las opciones, costos y tiempos de envío pueden variar según el destino y se confirman durante la compra. Si necesitas ayuda con un envío, escríbenos.',
    action: {
      href: '#contact-dialog',
      label: 'Contactar a AMG',
    },
  },
  {
    pattern: /\b(cambio|cambios|devolucion|devoluciones|reembolso|reembolsos)\b/,
    message:
      'Los reembolsos se solicitan dentro de los primeros 15 días naturales posteriores a la compra. La prenda debe conservar sus etiquetas originales y no presentar uso o alteraciones; no aplican para prendas hechas a la medida o de liquidación final. Desde tu Historial de Compras puedes asociar la orden a una solicitud de reembolso.',
    action: {
      href: '#contact-dialog',
      label: 'Enviar mensaje',
    },
  },
  {
    pattern: /\b(material|materiales|tela|telas|composicion|composiciones)\b/,
    message:
      'Los materiales varían según la prenda. Abre el detalle del producto desde su tarjeta para consultar la composición disponible.',
    action: { href: '#catalogo', label: 'Explorar prendas' },
  },
  {
    pattern: /\b(hombre|mujer|coleccion|catalogo|prenda|prendas|ropa)\b/,
    message:
      'Explora el catálogo y usa los filtros Todo, Mujer y Hombre para descubrir las prendas de cada colección.',
    action: { href: '#catalogo', label: 'Explorar catálogo' },
  },
];

function normalizeText(value) {
  return value
    .toLocaleLowerCase('es-MX')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getReply(question) {
  const normalizedQuestion = normalizeText(question);
  const match = replyRules.find(({ pattern }) => pattern.test(normalizedQuestion));
  if (match?.faqIndex !== undefined) return faq[match.faqIndex];
  if (match) return match;

  return {
    message:
      'Con gusto te orientamos. Explora las colecciones o consulta las preguntas frecuentes sobre Favoritos, tallas tradicionales, el Probador 3D y tu cuenta.',
    action: { href: '#catalogo', label: 'Ver colecciones' },
  };
}

function appendMessage(role, text, action) {
  const message = document.createElement('div');
  message.className = `assistant-message assistant-message-${role}`;

  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  message.append(paragraph);

  if (action) {
    const link = document.createElement('a');
    link.href = action.href;
    link.textContent = action.label;
    message.append(link);
  }

  messages.append(message);
  messages.scrollTop = messages.scrollHeight;
}

function sendMessage(text) {
  const question = text.trim();
  if (!question) return;

  appendMessage('user', question);
  const reply = getReply(question);
  appendMessage('bot', reply.message, reply.action);
}

function openAssistant() {
  panel.hidden = false;
  panel.setAttribute('aria-hidden', 'false');
  toggleButton.setAttribute('aria-expanded', 'true');
  panel.classList.add('is-open');
  input.focus({ preventScroll: true });
}

function closeAssistant() {
  toggleButton.setAttribute('aria-expanded', 'false');
  panel.setAttribute('aria-hidden', 'true');
  panel.classList.remove('is-open');
  toggleButton.focus();
  window.setTimeout(() => {
    if (toggleButton.getAttribute('aria-expanded') === 'false') panel.hidden = true;
  }, 200);
}

function showContactFeedback(message, isError = false) {
  if (!contactFeedback) return;
  contactFeedback.textContent = message;
  contactFeedback.hidden = !message;
  contactFeedback.classList.toggle('is-error', isError);
}

function mexicoCivilDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return Number.NaN;
  const parts = Object.fromEntries(
    mexicoDateFormatter.formatToParts(date).map(({ type, value: part }) => [type, part]),
  );
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
}

function isRefundWindowOpen(order) {
  if (order.estado !== 'pagada') return false;
  if ((order.articulos ?? []).some((item) => item.esAMedida || item.liquidacionFinal)) return false;
  const orderDay = mexicoCivilDay(order.fecha);
  const today = mexicoCivilDay(Date.now());
  const daysSincePurchase = (today - orderDay) / 86_400_000;
  return Number.isFinite(daysSincePurchase) && daysSincePurchase >= 0 && daysSincePurchase <= 15;
}

async function loadRefundableOrders(profileId, preferredOrderId = '') {
  if (!refundOrderSelect) return;
  refundOrderSelect.replaceChildren(
    new Option('Cargando compras elegibles…', ''),
  );
  refundOrderSelect.disabled = true;
  try {
    const orders = await favoritosCarrito.getPurchaseHistory(profileId);
    const refundableOrders = orders.filter(isRefundWindowOpen);
    refundOrderSelect.replaceChildren(new Option(
      refundableOrders.length ? 'Selecciona una compra elegible' : 'No hay compras elegibles',
      '',
    ));
    for (const order of refundableOrders) {
      const option = new Option(
        `Orden ${order.id} · ${new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(new Date(order.fecha))}`,
        order.id,
      );
      option.selected = String(order.id) === String(preferredOrderId);
      refundOrderSelect.append(option);
    }
    if (preferredOrderId && !refundableOrders.some((order) => String(order.id) === String(preferredOrderId))) {
      showContactFeedback('La orden seleccionada no está dentro del plazo de solicitud de reembolso.', true);
    }
    refundOrderSelect.disabled = refundableOrders.length === 0;
  } catch (error) {
    console.error('No se pudieron cargar las órdenes elegibles para reembolso.', error);
    refundOrderSelect.replaceChildren(new Option('No se pudieron cargar tus compras', ''));
    refundOrderSelect.disabled = true;
    showContactFeedback('No se pudieron cargar tus compras. Inténtalo de nuevo más tarde.', true);
  }
}

async function updateRefundRequestFields(preferredOrderId = '') {
  if (!contactRequestType || !refundRequestFields) return;
  const isRefundRequest = contactRequestType.value === 'reembolso';
  refundRequestFields.hidden = !isRefundRequest;
  if (refundOrderSelect) refundOrderSelect.required = isRefundRequest;
  if (refundConfirmation) refundConfirmation.required = isRefundRequest;
  if (isRefundRequest) {
    const profileId = getCurrentProfile()?.id;
    if (profileId) await loadRefundableOrders(profileId, preferredOrderId);
  }
}

function openContactDialog({ orderId = '' } = {}) {
  if (!contactDialog || !contactName || !contactEmail) return;
  if (!requireAuthenticatedUser(CONTACT_AUTH_MESSAGE)) return;

  const profile = getCurrentProfile();
  const accountEmail = String(profile?.email ?? '').trim();
  if (!accountEmail) {
    openAuthDialog('No pudimos cargar el correo de tu cuenta. Vuelve a iniciar sesión e inténtalo de nuevo.');
    return;
  }

  contactForm?.reset();
  contactName.value = String(profile?.nombre ?? '').trim();
  contactEmail.value = accountEmail;
  if (contactRequestType) contactRequestType.value = orderId ? 'reembolso' : 'consulta';
  showContactFeedback('');
  void updateRefundRequestFields(orderId);
  if (!contactDialog.open) contactDialog.showModal();
  contactName.focus();
}

function readLocalContactMessages() {
  const storedMessages = window.localStorage.getItem(CONTACT_STORAGE_KEY);
  if (!storedMessages) return [];
  const messages = JSON.parse(storedMessages);
  if (!Array.isArray(messages)) {
    throw new TypeError('El almacenamiento de mensajes no contiene una lista válida.');
  }
  return messages;
}

async function migrateLocalContactMessages(profile) {
  if (!supabase || !profile?.id || !profile.email) return;

  const messages = readLocalContactMessages();
  const accountEmail = String(profile.email).trim().toLocaleLowerCase('es-MX');
  const pendingMessages = [];
  const accountMessages = [];
  let assignedKeys = false;

  for (const message of messages) {
    if (String(message?.correo ?? '').trim().toLocaleLowerCase('es-MX') !== accountEmail) {
      pendingMessages.push(message);
      continue;
    }

    if (message.solicitud_tipo === 'reembolso' || message.orden_id) {
      pendingMessages.push(message);
      continue;
    }

    const migrationKey = message.migration_key || crypto.randomUUID();
    if (!message.migration_key) assignedKeys = true;
    accountMessages.push({ ...message, migration_key: migrationKey });
  }

  if (!accountMessages.length) return;
  const preparedMessages = [...pendingMessages, ...accountMessages];
  if (assignedKeys) {
    window.localStorage.setItem(CONTACT_STORAGE_KEY, JSON.stringify(preparedMessages));
  }

  const { error } = await supabase
    .from('mensajes_soporte')
    .upsert(
      accountMessages.map((message) => ({
        usuario_id: profile.id,
        fecha: message.fecha,
        remitente: message.remitente,
        correo: profile.email,
        asunto: message.asunto,
        cuerpo: message.cuerpo,
        estado: ['pendiente', 'en_proceso', 'resuelto'].includes(message.estado)
          ? message.estado
          : 'pendiente',
        migration_key: message.migration_key,
      })),
      { onConflict: 'migration_key', ignoreDuplicates: true },
    );
  if (error) throw error;

  if (pendingMessages.length) {
    window.localStorage.setItem(CONTACT_STORAGE_KEY, JSON.stringify(pendingMessages));
  } else {
    window.localStorage.removeItem(CONTACT_STORAGE_KEY);
  }
}

window.addEventListener('amg:auth-state', (event) => {
  const { profile, ready } = event.detail ?? {};
  if (!ready || !profile || !supabase) return;
  void migrateLocalContactMessages(profile).catch((error) => {
    console.error('No se pudieron migrar los mensajes locales a Supabase.', error);
  });
});

if (contactOpenButton) {
  contactOpenButton.addEventListener('click', () => openContactDialog());
}

if (contactDialog && contactCloseButton) {
  contactCloseButton.addEventListener('click', () => contactDialog.close());
  contactDialog.addEventListener('click', (event) => {
    if (event.target === contactDialog) contactDialog.close();
  });
}

if (contactForm && contactName && contactEmail && contactFeedback) {
  contactForm.addEventListener('submit', (event) => {
    void submitContactMessage(event);
  });
}

contactRequestType?.addEventListener('change', () => {
  void updateRefundRequestFields();
});

window.addEventListener('amg:refund-request', (event) => {
  const orderId = String(event.detail?.orderId ?? '');
  openContactDialog({ orderId });
});

async function submitContactMessage(event) {
  event.preventDefault();
  if (!requireAuthenticatedUser(CONTACT_AUTH_MESSAGE)) {
    contactDialog?.close();
    return;
  }

  const profile = getCurrentProfile();
  const accountEmail = String(profile?.email ?? '').trim();
  if (!accountEmail) {
    openAuthDialog('No pudimos cargar el correo de tu cuenta. Vuelve a iniciar sesión e inténtalo de nuevo.');
    return;
  }

  const formData = new FormData(contactForm);
  const requestType = String(formData.get('solicitudTipo') ?? 'consulta');
  const orderId = String(formData.get('ordenId') ?? '').trim();
  const refundConditionsConfirmed = formData.get('condicionesReembolso') === 'on';
  const record = {
    fecha: new Date().toISOString(),
    remitente: String(formData.get('remitente') ?? '').trim(),
    correo: accountEmail,
    asunto: String(formData.get('asunto') ?? '').trim(),
    cuerpo: String(formData.get('cuerpo') ?? '').trim(),
    estado: 'pendiente',
    solicitud_tipo: requestType,
    orden_id: requestType === 'reembolso' ? orderId : null,
    condiciones_reembolso_confirmadas: refundConditionsConfirmed,
  };

  if (!record.remitente || !record.correo || !record.asunto || !record.cuerpo) {
    showContactFeedback('Completa todos los campos antes de enviar.', true);
    return;
  }

  if (requestType === 'reembolso' && (!orderId || !refundConditionsConfirmed)) {
    showContactFeedback(
      !orderId
        ? 'Selecciona la orden y confirma las condiciones para solicitar un reembolso.'
        : 'Confirma que las prendas cumplen las condiciones para solicitar un reembolso.',
      true,
    );
    return;
  }

  contactEmail.value = accountEmail;
  if (!contactEmail.validity.valid) {
    showContactFeedback('Escribe un correo de contacto válido.', true);
    contactEmail.focus();
    return;
  }

  try {
    if (supabase) {
      if (requestType === 'reembolso') {
        const { error } = await supabase.rpc('request_amg_refund', {
          p_orden_id: orderId,
          p_remitente: record.remitente,
          p_cuerpo: record.cuerpo,
          p_condiciones_confirmadas: refundConditionsConfirmed,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.from('mensajes_soporte').insert({
          usuario_id: profile.id,
          remitente: record.remitente,
          correo: record.correo,
          asunto: record.asunto,
          cuerpo: record.cuerpo,
          estado: record.estado,
          solicitud_tipo: 'consulta',
          orden_id: null,
          condiciones_reembolso_confirmadas: false,
        });
        if (error) throw error;
      }
    } else {
      const pendingMessages = readLocalContactMessages();
      window.localStorage.setItem(
        CONTACT_STORAGE_KEY,
        JSON.stringify([...pendingMessages, record]),
      );
    }
  } catch (error) {
    console.error('No se pudo guardar el mensaje de contacto.', error);
    showContactFeedback(
      'No se pudo guardar tu mensaje. Inténtalo de nuevo más tarde.',
      true,
    );
    return;
  }

  contactForm.reset();
  void updateRefundRequestFields();
  contactDialog.close();
  if (requestType === 'reembolso') {
    window.dispatchEvent(new CustomEvent('amg:purchase-history-refresh'));
  }
  window.dispatchEvent(new CustomEvent('amg:toast', {
    detail: { message: 'Tu mensaje ha sido enviado al equipo de soporte de AMG' },
  }));
}

if (toggleButton && panel && closeButton && form && input && messages && suggestions) {
  suggestions.replaceChildren(
    ...faq.map(({ question }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.assistantQuestion = question;
      button.textContent = question;
      return button;
    }),
  );

  toggleButton.addEventListener('click', () => {
    if (toggleButton.getAttribute('aria-expanded') === 'true') closeAssistant();
    else openAssistant();
  });

  closeButton.addEventListener('click', closeAssistant);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    sendMessage(input.value);
    input.value = '';
    input.focus();
  });

  suggestions.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const suggestion = event.target.closest('[data-assistant-question]');
    if (!suggestion) return;
    sendMessage(suggestion.dataset.assistantQuestion);
    input.focus();
  });

  messages.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a');
    if (!link) return;
    if (link.getAttribute('href') === '#contact-dialog') {
      event.preventDefault();
      closeAssistant();
      openContactDialog();
      return;
    }
    if (link.getAttribute('href') === '#auth-open') {
      document.querySelector('#auth-open')?.click();
    }
    closeAssistant();
  });

  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAssistant();
  });
}
