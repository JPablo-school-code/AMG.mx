import { supabase } from './supabaseClient.js';
import { favoritosCarrito } from './favoritosCarrito.js';

const PRODUCT_FIELDS = 'id,nombre,descripcion,precio,categoria,genero,color,imagen_url';
const DEMO_PRODUCTS = [
  {
    id: 'demo-puffer-luz',
    nombre: 'Puffer Luz',
    descripcion: 'Abrigo acolchado ligero para los días frescos.',
    precio: 1890,
    categoria: 'Puffers',
    genero: 'Mujer',
    color: 'Arena',
    imagen_url: 'https://images.unsplash.com/photo-1548126032-079a0fb0099d?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-abrigo-norte',
    nombre: 'Abrigo Norte',
    descripcion: 'Una silueta clásica con textura suave.',
    precio: 2490,
    categoria: 'Abrigos',
    genero: 'Mujer',
    color: 'Camel',
    imagen_url: 'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-sueter-bruma',
    nombre: 'Suéter Bruma',
    descripcion: 'Tejido cómodo de punto para combinar en capas.',
    precio: 1190,
    categoria: 'Suéteres',
    genero: 'Hombre',
    color: 'Marfil',
    imagen_url: 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-pantalon-linea',
    nombre: 'Pantalón Línea',
    descripcion: 'Corte recto y caída relajada para todos los días.',
    precio: 1390,
    categoria: 'Pantalones',
    genero: 'Mujer',
    color: 'Chocolate',
    imagen_url: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-camisa-sur',
    nombre: 'Camisa Sur',
    descripcion: 'Camisa versátil en algodón de tacto suave.',
    precio: 990,
    categoria: 'Camisas',
    genero: 'Hombre',
    color: 'Blanco',
    imagen_url: 'https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-playera-esencial',
    nombre: 'Playera Esencial',
    descripcion: 'Una básica de algodón para usar una y otra vez.',
    precio: 590,
    categoria: 'Playeras',
    genero: 'Hombre',
    color: 'Gris piedra',
    imagen_url: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-jean-origen',
    nombre: 'Jean Origen',
    descripcion: 'Denim de lavado medio con ajuste contemporáneo.',
    precio: 1290,
    categoria: 'Jeans',
    genero: 'Mujer',
    color: 'Azul índigo',
    imagen_url: 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'demo-puffer-alto',
    nombre: 'Puffer Alto',
    descripcion: 'Volumen ligero y abrigo para acompañarte afuera.',
    precio: 1990,
    categoria: 'Puffers',
    genero: 'Hombre',
    color: 'Oliva',
    imagen_url: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=85',
  },
];

const currencyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es-MX')
    .trim();
}

function normalizeProduct(product, index) {
  return {
    id: String(product.id ?? `producto-${index}`),
    nombre: String(product.nombre ?? 'Prenda AMG'),
    descripcion: String(product.descripcion ?? ''),
    precio: Number.isFinite(Number(product.precio)) ? Number(product.precio) : 0,
    categoria: String(product.categoria ?? ''),
    genero: String(product.genero ?? ''),
    color: String(product.color ?? 'Color único'),
    imagen_url: String(product.imagen_url ?? ''),
  };
}

function makeElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function initializeCatalog() {
  const grid = document.querySelector('#catalog-grid');
  if (!grid) return;

  const status = document.querySelector('#catalog-status');
  const feedback = document.querySelector('#store-feedback');
  const emptyState = document.querySelector('#empty-catalog');
  const searchInput = document.querySelector('#catalog-search');
  const suggestions = document.querySelector('#product-suggestions');
  const favoritesCount = document.querySelector('#favorites-count');
  const cartCount = document.querySelector('#cart-count');
  const favoritesToggle = document.querySelector('[data-favorites-toggle]');
  const cartToggle = document.querySelector('#cart-toggle');
  const cartPanel = document.querySelector('#cart-panel');
  const cartContent = document.querySelector('#cart-content');

  let products = [];
  let sourceLabel = '';
  let activeGender = 'Todo';
  let activeCategory = 'Todo';
  let favoritesOnly = false;
  let productsLoaded = false;
  let storeState = favoritosCarrito.getSnapshot();

  function updateCounters() {
    favoritesCount.textContent = String(storeState.favorites.size);
    cartCount.textContent = String(
      storeState.cart.reduce((total, item) => total + Number(item.quantity), 0),
    );
  }

  function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle('is-error', isError);
  }

  function createProductCard(product) {
    const card = makeElement('article', 'product-card');
    const imageWrap = makeElement('div', 'product-image-wrap');
    const placeholder = makeElement('div', 'product-image-placeholder', 'AMG');
    placeholder.hidden = true;

    const image = makeElement('img', 'product-image');
    image.alt = product.nombre;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      image.hidden = true;
      placeholder.hidden = false;
    }, { once: true });

    function showImagePlaceholder() {
      image.hidden = true;
      placeholder.hidden = false;
    }

    if (!product.imagen_url.trim()) {
      showImagePlaceholder();
    } else {
      try {
        const imageUrl = new URL(product.imagen_url, window.location.origin);
        if (['http:', 'https:'].includes(imageUrl.protocol)) image.src = imageUrl.href;
        else showImagePlaceholder();
      } catch (error) {
        console.warn(`URL de imagen inválida para "${product.nombre}".`, error);
        showImagePlaceholder();
      }
    }

    const favoriteButton = makeElement(
      'button',
      `favorite-button${storeState.favorites.has(product.id) ? ' is-favorite' : ''}`,
      storeState.favorites.has(product.id) ? '♥' : '♡',
    );
    favoriteButton.type = 'button';
    favoriteButton.dataset.action = 'favorite';
    favoriteButton.disabled = !storeState.isReady || Boolean(storeState.error);
    favoriteButton.setAttribute('aria-pressed', String(storeState.favorites.has(product.id)));
    favoriteButton.setAttribute(
      'aria-label',
      `${storeState.favorites.has(product.id) ? 'Quitar de' : 'Agregar a'} favoritos: ${product.nombre}`,
    );

    const category = makeElement('span', 'product-category', product.categoria);
    imageWrap.append(image, placeholder, favoriteButton, category);

    const details = makeElement('div', 'product-details');
    const title = makeElement('h3', 'product-name', product.nombre);
    const description = makeElement('p', 'product-description', product.descripcion);
    const color = makeElement('p', 'product-color', product.color);
    const price = makeElement('p', 'product-price', currencyFormatter.format(product.precio));
    details.append(title, description, color, price);

    const actions = makeElement('div', 'product-actions');
    const sizeLabel = makeElement('label', 'visually-hidden', `Talla para ${product.nombre}`);
    const sizeSelect = makeElement('select', 'product-size');
    sizeSelect.setAttribute('aria-label', `Seleccionar talla para ${product.nombre}`);
    for (const size of ['XS', 'S', 'M', 'L', 'XL']) {
      const option = makeElement('option', '', size);
      option.value = size;
      if (size === 'M') option.selected = true;
      sizeSelect.append(option);
    }
    sizeLabel.append(sizeSelect);

    const addButton = makeElement('button', 'add-to-cart-button', 'Agregar al carrito');
    addButton.type = 'button';
    addButton.dataset.action = 'add-to-cart';
    addButton.disabled = !storeState.isReady || Boolean(storeState.error);

    const sizeLink = makeElement('a', 'calculate-size-link', 'Calcular mi talla');
    sizeLink.href = '#probador';
    actions.append(sizeLabel, addButton, sizeLink);

    card.dataset.productId = product.id;
    card.append(imageWrap, details, actions);
    return card;
  }

  function getVisibleProducts() {
    const query = normalizeText(searchInput.value);
    return products.filter((product) => {
      const matchesGender =
        activeGender === 'Todo' || normalizeText(product.genero) === normalizeText(activeGender);
      const matchesCategory =
        activeCategory === 'Todo' ||
        normalizeText(product.categoria) === normalizeText(activeCategory);
      const matchesQuery = !query || normalizeText(product.nombre).includes(query);
      const matchesFavorites = !favoritesOnly || storeState.favorites.has(product.id);
      return matchesGender && matchesCategory && matchesQuery && matchesFavorites;
    });
  }

  function updateSuggestions() {
    const query = normalizeText(searchInput.value);
    const matches = products
      .filter((product) => !query || normalizeText(product.nombre).includes(query))
      .slice(0, 8);
    suggestions.replaceChildren(
      ...matches.map((product) => {
        const option = document.createElement('option');
        option.value = product.nombre;
        return option;
      }),
    );
  }

  function renderProducts() {
    const visibleProducts = getVisibleProducts();
    grid.replaceChildren(...visibleProducts.map(createProductCard));
    grid.setAttribute('aria-busy', 'false');
    emptyState.hidden = visibleProducts.length > 0;
    status.textContent = `${visibleProducts.length} ${
      visibleProducts.length === 1 ? 'prenda' : 'prendas'
    } · ${sourceLabel}${favoritesOnly ? ' · mostrando favoritos' : ''}`;
    updateSuggestions();
  }

  function renderCart() {
    if (storeState.cart.length === 0) {
      cartContent.replaceChildren(makeElement('p', 'empty-cart', 'Tu carrito está vacío.'));
      return;
    }

    const list = makeElement('ul', 'cart-items');
    let total = 0;
    let hasPrices = false;

    storeState.cart.forEach((item) => {
      const product = products.find((entry) => entry.id === item.productId);
      const row = makeElement('li', 'cart-item');
      const productName = product?.nombre ?? 'Prenda no disponible';
      const descriptionText = product
        ? `${productName} · Talla ${item.size} · ${item.quantity} × ${currencyFormatter.format(product.precio)}`
        : `${productName} · Talla ${item.size} · ${item.quantity} pzas.`;
      const description = makeElement('span', 'cart-item-description', descriptionText);
      if (product) {
        const lineTotal = product.precio * item.quantity;
        total += lineTotal;
        hasPrices = true;
      }

      const removeButton = makeElement('button', 'text-button', 'Quitar');
      removeButton.type = 'button';
      removeButton.dataset.removeCartProductId = item.productId;
      removeButton.dataset.removeCartSize = item.size;
      removeButton.disabled = !storeState.isReady || Boolean(storeState.error);
      row.append(description, removeButton);
      list.append(row);
    });

    const content = [list];
    if (hasPrices) {
      const totalRow = makeElement('p', 'cart-total');
      totalRow.append(
        makeElement('span', '', 'Total'),
        makeElement('strong', '', currencyFormatter.format(total)),
      );
      content.push(totalRow);
    }
    cartContent.replaceChildren(...content);
  }

  function setPanelOpen(panel, toggle, isOpen) {
    panel.hidden = !isOpen;
    toggle.setAttribute('aria-expanded', String(isOpen));
  }

  document.querySelectorAll('.gender-filter').forEach((button) => {
    button.addEventListener('click', () => {
      activeGender = button.dataset.gender;
      document.querySelectorAll('.gender-filter').forEach((filter) => {
        const isActive = filter === button;
        filter.classList.toggle('is-active', isActive);
        filter.setAttribute('aria-pressed', String(isActive));
      });
      renderProducts();
    });
  });

  document.querySelectorAll('.category-filter').forEach((button) => {
    button.addEventListener('click', () => {
      activeCategory = button.dataset.category;
      document.querySelectorAll('.category-filter').forEach((filter) => {
        const isActive = filter === button;
        filter.classList.toggle('is-active', isActive);
        filter.setAttribute('aria-pressed', String(isActive));
      });
      renderProducts();
    });
  });

  searchInput.addEventListener('input', renderProducts);

  favoritesToggle.addEventListener('click', () => {
    favoritesOnly = !favoritesOnly;
    favoritesToggle.setAttribute('aria-pressed', String(favoritesOnly));
    favoritesToggle.setAttribute(
      'aria-label',
      favoritesOnly ? 'Mostrar todo el catálogo' : 'Mostrar favoritos',
    );
    favoritesToggle.classList.toggle('is-active', favoritesOnly);
    document.querySelector('#catalogo').scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    renderProducts();
  });

  grid.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    const action = event.target.closest('[data-action]');
    if (!action) return;

    const card = action.closest('.product-card');
    const product = products.find((item) => item.id === card.dataset.productId);
    if (!product) return;

    action.disabled = true;
    try {
      if (action.dataset.action === 'favorite') {
        const isFavorite = await favoritosCarrito.toggleFavorite(product.id);
        const destination = storeState.isAuthenticated ? 'tu cuenta' : 'este dispositivo';
        showFeedback(
          isFavorite
            ? `Prenda agregada a Favoritos en ${destination}.`
            : `Prenda eliminada de Favoritos en ${destination}.`,
        );
      } else if (action.dataset.action === 'add-to-cart') {
        await favoritosCarrito.addToCart(
          product.id,
          card.querySelector('.product-size').value,
        );
        const destination = storeState.isAuthenticated ? 'tu cuenta' : 'este dispositivo';
        showFeedback(`Prenda agregada al carrito en ${destination}.`);
      }
    } catch (error) {
      console.error('No se pudo actualizar Favoritos o Carrito.', error);
      showFeedback(
        `No se pudo guardar el cambio. ${error.message ?? 'Inténtalo de nuevo.'}`,
        true,
      );
    } finally {
      renderProducts();
      if (!cartPanel.hidden) renderCart();
    }
  });

  grid.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('.calculate-size-link');
    if (!link) return;
    event.preventDefault();
    document.querySelector('#probador').scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  });

  cartToggle.addEventListener('click', () => {
    const isOpen = cartPanel.hidden;
    setPanelOpen(cartPanel, cartToggle, isOpen);
    if (isOpen) renderCart();
  });

  document.querySelector('#cart-close').addEventListener('click', () => {
    setPanelOpen(cartPanel, cartToggle, false);
  });

  cartContent.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    const removeButton = event.target.closest('[data-remove-cart-product-id]');
    if (!removeButton) return;
    removeButton.disabled = true;
    try {
      await favoritosCarrito.removeFromCart(
        removeButton.dataset.removeCartProductId,
        removeButton.dataset.removeCartSize,
      );
      const destination = storeState.isAuthenticated ? 'tu cuenta' : 'este dispositivo';
      showFeedback(`Prenda eliminada del carrito en ${destination}.`);
    } catch (error) {
      console.error('No se pudo eliminar la prenda del carrito.', error);
      showFeedback(
        `No se pudo eliminar la prenda. ${error.message ?? 'Inténtalo de nuevo.'}`,
        true,
      );
    } finally {
      renderCart();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    setPanelOpen(cartPanel, cartToggle, false);
  });

  async function loadProducts() {
    if (!supabase) {
      sourceLabel = 'prendas de demostración · configura Supabase para usar tu catálogo';
      console.info('Supabase no está configurado; se mostrarán prendas de demostración.');
      favoritosCarrito.setCatalogProductIds([], false);
      return DEMO_PRODUCTS.map(normalizeProduct);
    }

    try {
      const { data, error } = await supabase
        .from('productos')
        .select(PRODUCT_FIELDS)
        .order('nombre', { ascending: true });

      if (error) throw error;
      if (data?.length) {
        sourceLabel = 'catálogo de Supabase';
        favoritosCarrito.setCatalogProductIds(
          data.map((product) => product.id).filter((id) => id != null),
          true,
        );
        return data.map(normalizeProduct);
      }

      sourceLabel = 'prendas de demostración · Supabase no tiene productos todavía';
      favoritosCarrito.setCatalogProductIds([], false);
      return DEMO_PRODUCTS.map(normalizeProduct);
    } catch (error) {
      console.warn('No se pudo cargar productos de Supabase; se usará el catálogo de demostración.', error);
      sourceLabel = 'prendas de demostración · no se pudo conectar con Supabase';
      favoritosCarrito.setCatalogProductIds([], false);
      return DEMO_PRODUCTS.map(normalizeProduct);
    }
  }

  favoritosCarrito.subscribe((state) => {
    storeState = state;
    updateCounters();
    if (state.error) {
      showFeedback(`No se pudo sincronizar tu cuenta con Supabase. ${state.error}`, true);
    } else if (!state.isReady) {
      showFeedback('Sincronizando tus Favoritos y Carrito…');
    } else {
      showFeedback('');
    }
    if (productsLoaded) {
      renderProducts();
      if (!cartPanel.hidden) renderCart();
    }
  });

  favoritosCarrito.initialize().catch((error) => {
    console.error('No se pudo iniciar la persistencia de Favoritos y Carrito.', error);
    showFeedback('No se pudo inicializar la sesión de tu tienda.', true);
  });

  updateCounters();
  loadProducts()
    .then((loadedProducts) => {
      products = loadedProducts;
      productsLoaded = true;
      renderProducts();
      if (!cartPanel.hidden) renderCart();
    })
    .catch((error) => {
      console.error('No se pudo inicializar el catálogo.', error);
      products = DEMO_PRODUCTS.map(normalizeProduct);
      sourceLabel = 'prendas de demostración · error al preparar el catálogo';
      favoritosCarrito.setCatalogProductIds([], false);
      productsLoaded = true;
      renderProducts();
    });
}

initializeCatalog();
