const toggleButton = document.querySelector('#assistant-toggle');
const panel = document.querySelector('#assistant-panel');
const closeButton = document.querySelector('#assistant-close');
const form = document.querySelector('#assistant-form');
const input = document.querySelector('#assistant-input');
const messages = document.querySelector('#assistant-messages');

const replyRules = [
  {
    pattern: /\b(probador|maniqui|3d)\b/,
    message:
      'En el probador 3D puedes ajustar altura, pecho, cintura y cadera para obtener una referencia de talla. La recomendación es orientativa y puede variar según el corte.',
    action: { href: '#probador', label: 'Abrir probador 3D' },
  },
  {
    pattern: /\b(talla|tallas|medida|medidas|ajuste|size)\b/,
    message:
      'Para encontrar una talla de referencia, ajusta tus medidas en el probador virtual. Considera también el corte y la descripción de cada prenda.',
    action: { href: '#probador', label: 'Calcular mi talla' },
  },
  {
    pattern: /\b(envio|envios|entrega|entregas|paquete)\b/,
    message:
      'Las opciones, costos y tiempos de envío pueden variar según el destino y se confirman durante la compra. Si necesitas ayuda con un envío, escríbenos.',
    action: {
      href: 'mailto:amgalamedida@gmail.com?subject=Consulta%20sobre%20env%C3%ADos',
      label: 'Contactar a AMG',
    },
  },
  {
    pattern: /\b(cambio|cambios|devolucion|devoluciones|reembolso|reembolsos)\b/,
    message:
      'Las condiciones de cambios y devoluciones dependen de la política vigente de la tienda. Para recibir información actualizada, nuestro equipo puede orientarte directamente.',
    action: {
      href: 'mailto:amgalamedida@gmail.com?subject=Consulta%20sobre%20cambios',
      label: 'Consultar por correo',
    },
  },
  {
    pattern: /\b(material|materiales|tela|telas|composicion|composiciones)\b/,
    message:
      'Los materiales varían según la prenda. Revisa su descripción en el catálogo; si no encuentras la composición que buscas, envíanos el nombre del producto y te ayudamos.',
    action: {
      href: 'mailto:amgalamedida@gmail.com?subject=Consulta%20sobre%20materiales',
      label: 'Preguntar por una prenda',
    },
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
  if (match) return match;

  return {
    message:
      'Con gusto te orientamos. Puedes explorar las colecciones para encontrar tu estilo o usar el probador 3D para consultar una talla de referencia.',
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

if (toggleButton && panel && closeButton && form && input && messages) {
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

  panel.querySelector('.assistant-suggestions').addEventListener('click', (event) => {
    const suggestion = event.target.closest('[data-assistant-question]');
    if (!suggestion) return;
    sendMessage(suggestion.dataset.assistantQuestion);
    input.focus();
  });

  messages.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeAssistant();
  });

  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAssistant();
  });
}
