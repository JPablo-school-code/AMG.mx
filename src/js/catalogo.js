import { supabase } from './supabaseClient.js';
import { favoritosCarrito } from './favoritosCarrito.js';
import {
  getCurrentProfile,
  isAuthInitialized,
  isAuthenticated,
  openAuthDialog,
} from './auth.js';

const PRODUCT_FIELDS = 'id,nombre,descripcion,precio,categoria,genero,color,materiales,imagen_url,stock,es_a_medida,liquidacion_final';
const FITTING_SIZE_NOTICE = "La talla de la prenda se seleccionó de acuerdo con el resultado de 'Tu probador virtual'.";
const STANDARD_SIZES = ['S', 'M', 'L', 'XL'];
const DEMO_CATEGORIES = {
  Abrigos: {
    label: 'Abrigo',
    material: 'Lana reciclada y forro de viscosa',
    names: [
      'Abrigo Trench de Corte Clásico', 'Abrigo Largo de Lana Urbana', 'Abrigo Recto Cuello Alto',
      'Abrigo Cruzado Doble Botonadura', 'Abrigo Minimalista Línea A',
    ],
    menNames: [
      'Abrigo de Lana y Cachemira Estructurado', 'Gabardina Técnica Urbana', 'Abrigo Cruzado de Paño Peinado',
      'Abrigo de Lana con Cuello Alto', 'Abrigo Relajado de Hombro Natural',
    ],
    prices: [799, 849, 899, 749, 799],
    images: [12955866, 21835288, 19354455, 31529647, 1721559],
    imagesMen: [
      19787730, 6764918, 21644527, 1643025, 6764932,
    ],
    descriptions: [
      'Mezcla de lana virgen y viscosa, corte trench recto con solapa de muesca, cinturón desmontable y botones de corozo.',
      'Paño de lana y cachemira, silueta larga de hombro estructurado, bolsillos ribeteados y abertura posterior reforzada.',
      'Lana peinada de tacto compacto, cuello alto de línea limpia, corte regular y cierre frontal con broches ocultos.',
      'Paño doble faz, corte cruzado con pinzas de entalle, botones grabados y costuras interiores pulidas.',
      'Mezcla de lana ligera, silueta en A con caída fluida, hombro natural y bolsillos laterales discretos.',
    ],
    menDescriptions: [
      'Lana virgen con cachemira, corte recto de hombro estructurado, solapa de muesca y bolsillos de vivo.',
      'Gabardina de algodón repelente al agua, silueta trench larga, canesú posterior y costuras selladas.',
      'Paño de lana peinada, corte cruzado regular, botones de corozo y abertura posterior reforzada.',
      'Lana doble faz, silueta recta de cuello alto, puños limpios y cierre frontal oculto.',
      'Mezcla de lana ligera, corte relajado de hombro natural, bolsillos ribeteados y forro de viscosa.',
    ],
  },
  Puffers: {
    label: 'Puffer',
    material: 'Nylon reciclado con aislamiento ligero',
    names: [
      'Puffer Corto Acolchado Ligero', 'Puffer Oversize de Cuello Alto', 'Puffer Urbano con Capucha',
      'Puffer Crop de Paneles Diagonales', 'Puffer Largo de Relleno Ligero',
    ],
    menNames: [
      'Puffer Técnico de Cuello Alto', 'Puffer Ripstop de Corte Recto', 'Puffer Urbano Impermeable',
      'Puffer Acolchado de Largo Medio', 'Parka Puffer de Aislamiento Ligero',
    ],
    prices: [849, 899, 799, 879, 899],
    images: [11258333, 3214729, 31897918, 33071565, 15874605],
    imagesMen: [
      6626749, 21567458, 11124833, 19426409, 10005224,
    ],
    descriptions: [
      'Nylon ripstop con aislamiento sintético ligero, corte corto, canales acolchados regulares y cierre frontal protegido.',
      'Nylon técnico mate con relleno térmico, volumen oversized, cuello alto y puños elásticos de recuperación suave.',
      'Poliamida repelente al agua, capucha ajustable, silueta urbana recta y costuras interiores reforzadas.',
      'Nylon ligero de paneles diagonales, largo cropped, cintura limpia y cierre de espiral con solapa interior.',
      'Microfibra resistente con aislamiento de fibra hueca, corte largo, bolsillos con broche y bajo ajustable.',
    ],
    menDescriptions: [
      'Nylon técnico mate con relleno térmico, corte regular de cuello alto, puños elásticos y cierre bidireccional.',
      'Poliamida ripstop impermeable, silueta recta, capucha ajustable y bolsillos laterales con cierre.',
      'Nylon de alta densidad con aislamiento ligero, fit urbano, costuras selladas y tapeta cortaviento.',
      'Microfibra acolchada de largo medio, corte relajado, paneles diagonales y bolsillos con broche.',
      'Poliéster reciclado con relleno térmico, corte parka, cordón ajustable y costuras interiores reforzadas.',
    ],
  },
  'Suéteres': {
    label: 'Suéter',
    material: 'Algodón orgánico y fibras suaves',
    names: [
      'Suéter Minimalista de Punto', 'Suéter Oversize con Cremallera', 'Cardigan Texturizado de Botones',
      'Suéter de Cuello Alto Acanalado', 'Suéter Ligero de Cuello Redondo',
    ],
    menNames: [
      'Suéter Merino de Cuello Alto', 'Cardigan Oversize con Cremallera', 'Suéter Trenzado de Algodón',
      'Jersey Ligero de Cuello Redondo', 'Cardigan Largo de Punto Texturizado',
    ],
    prices: [499, 599, 549, 699, 649],
    images: [40386093, 40386092, 7585677, 5789010, 7585681],
    imagesMen: [
      31009744, 15079022, 11722770, 6328420, 18758195,
    ],
    descriptions: [
      'Algodón peinado de punto fino, corte regular de hombro natural, cuello ribeteado y costuras laterales limpias.',
      'Mezcla de merino y acrílico suave, volumen oversized, cuello alto con cierre metálico y puños acanalados.',
      'Algodón texturizado con relieve, silueta recta, botonadura de corozo y tapeta interior reforzada.',
      'Lana merino ligera, cuello alto acanalado, fit slim y terminaciones elásticas en puños y cintura.',
      'Punto de algodón mercerizado, corte regular de cuello redondo, hombro clásico y pespuntes finos en ribetes.',
    ],
    menDescriptions: [
      'Lana merino extrafina, corte recto de cuello alto, puños acanalados y costuras de hombro reforzadas.',
      'Algodón peinado de galga media, silueta oversized, cremallera metálica y bolsillos de parche.',
      'Mezcla de algodón y lana, punto trenzado de corte regular, cuello ribeteado y remates acanalados.',
      'Viscosa y algodón mercerizado, fit ligero de cuello redondo, costuras planas y puños limpios.',
      'Algodón bouclé de textura marcada, cardigan largo de corte relajado, botones de corozo y bolsillos aplicados.',
    ],
  },
  Pantalones: {
    label: 'Pantalón',
    material: 'Sarga de algodón con elastano',
    names: [
      'Pantalón Recto de Sarga', 'Pantalón Wide Leg de Tiro Alto', 'Pantalón Tailored de Pierna Amplia',
      'Pantalón Cargo de Bolsillos Limpios', 'Pantalón Recto con Pinzas',
    ],
    menNames: [
      'Pantalón Chino Recto de Sarga', 'Pantalón Wide Leg de Lana Fría', 'Pantalón Cargo de Ripstop',
      'Pantalón Sastre con Pinzas', 'Pantalón Jogger de Algodón Premium',
    ],
    prices: [499, 599, 649, 699, 749],
    images: [39457504, 39457813, 17135748, 24839164, 7202782],
    imagesMen: [
      2897529, 16238583, 7821326, 16586907, 16966391,
    ],
    descriptions: [
      'Sarga de algodón peinado con elastano, pierna recta, pretina firme y bolsillos traseros ribeteados.',
      'Twill de algodón de caída fluida, tiro alto estructurado, pierna wide leg y pinzas frontales.',
      'Mezcla de lana fría y viscosa, corte tailored amplio, cierre oculto y bolsillos de vivo dobles.',
      'Sarga resistente de algodón, silueta cargo recta, bolsillos laterales con fuelle y costuras reforzadas.',
      'Algodón con acabado lavado, pierna recta, pinzas delanteras y dobladillo con pespunte doble.',
    ],
    menDescriptions: [
      'Sarga de algodón con elastano, corte chino recto, pretina reforzada y bolsillos de ribete traseros.',
      'Lana fría y viscosa, silueta wide leg de tiro medio, pinzas frontales y cierre oculto.',
      'Nylon ripstop resistente, fit cargo relajado, bolsillos con fuelle y costuras de unión reforzadas.',
      'Mezcla de lana peinada, corte sastre con pinzas, bolsillos de vivo y dobladillo con puntada invisible.',
      'Felpa de algodón premium, corte jogger, cintura con cordón y puños acanalados de alta recuperación.',
    ],
  },
  Camisas: {
    label: 'Camisa',
    material: 'Popelina de algodón premium',
    names: [
      'Camisa Oxford de Corte Clásico', 'Camisa de Lino Cuello Mao', 'Camisa Oversize de Popelina',
      'Camisa Relaxed Fit de Rayas Finas', 'Camisa Camp Collar de Algodón',
    ],
    menNames: [
      'Camisa Sastre de Popelina Compacta', 'Sobrecamisa de Lino Lavado', 'Camisa Boxy de Algodón',
      'Camisa Casual de Rayas Finas', 'Camisa Resort de Cuello Abierto',
    ],
    prices: [399, 449, 499, 549, 599],
    images: [15355809, 3378892, 20165098, 35115836, 8373870],
    imagesMen: [
      16062780, 2421356, 19852754, 31618286, 17890975,
    ],
    descriptions: [
      'Popelina de algodón peinado, corte Oxford regular, cuello con botones y costuras de hombro reforzadas.',
      'Lino lavado de fibra larga, cuello Mao, silueta recta y tapeta frontal con botones de corozo.',
      'Popelina compacta de alta densidad, volumen oversized, hombro caído y pliegue central posterior.',
      'Algodón ligero de rayas finas, fit relajado, puño ajustable y canesú doble para mejor caída.',
      'Algodón mercerizado, cuello camp de solapa abierta, manga corta y bajo recto con pespunte limpio.',
    ],
    menDescriptions: [
      'Popelina compacta de algodón peinado, corte sastre regular, cuello estructurado y botones cosidos en cruz.',
      'Lino lavado de fibra larga, silueta de sobrecamisa, bolsillos de parche y costuras dobles en el canesú.',
      'Algodón mercerizado de tacto fresco, corte boxy, hombros caídos y tapeta frontal reforzada.',
      'Popelina de algodón con rayas finas, fit relajado, puños ajustables y canesú posterior doble.',
      'Mezcla de lino y algodón transpirable, corte resort de cuello abierto, manga corta y bajo recto pespunteado.',
    ],
  },
  Jeans: {
    label: 'Jean',
    material: 'Denim de algodón con acabado lavado',
    names: [
      'Jean Recto de Lavado Medio', 'Jean Wide Leg de Tiro Alto', 'Jean Slim de Denim Suave',
      'Jean Mom Fit de Inspiración Vintage', 'Jean Straight de Corte Clásico',
    ],
    menNames: [
      'Jean Carpenter de Denim Rígido', 'Jean Tapered de Lavado Oscuro', 'Jean Relaxed de Tiro Medio',
      'Jean Cónico con Costura Contrastante', 'Jean Loose Fit de Algodón de 14 oz',
    ],
    prices: [599, 649, 699, 749, 799],
    images: [3873012, 12175059, 17515363, 7716953, 4440876],
    imagesMen: [
      4258605, 2229712, 31988321, 9775671, 3684772,
    ],
    descriptions: [
      'Denim rígido de algodón de 14 oz, pierna recta, lavado medio y remaches metálicos en puntos de tensión.',
      'Denim índigo de 13 oz, tiro alto, pierna wide leg y costura lateral pespunteada en contraste.',
      'Denim de algodón con elastano, corte slim, lavado suave y bragueta con cierre metálico reforzado.',
      'Denim vintage de 12 oz, fit mom de cintura alta, pinzas posteriores y abrasión localizada.',
      'Sarga denim de 14 oz, corte straight clásico, cinco bolsillos y doble pespunte en costuras principales.',
    ],
    menDescriptions: [
      'Denim rígido de algodón de 14 oz, corte carpenter, bolsillos utilitarios y remaches metálicos reforzados.',
      'Denim índigo de lavado oscuro, fit tapered, bragueta con cierre metálico y costuras laterales contrastantes.',
      'Algodón denim de peso medio, silueta relaxed de tiro medio, cinco bolsillos y dobladillo con doble pespunte.',
      'Denim stretch de trama compacta, corte cónico, costura contrastante y remaches en puntos de tensión.',
      'Denim de algodón de 14 oz sin elasticidad, loose fit, bolsillos amplios y botón metálico mate.',
    ],
  },
  Playeras: {
    label: 'Playera',
    material: 'Jersey de algodón orgánico',
    names: [
      'Playera Esencial de Cuello Redondo', 'Playera Oversize de Algodón', 'Playera Boxy de Hombro Caído',
      'Playera Básica de Corte Recto', 'Playera Heavy Cotton Urbana',
    ],
    menNames: [
      'Playera Jersey Pesado de Cuello Rib', 'Playera Oversize de Algodón Pima',
      'Playera Raglán de Costuras en Contraste', 'Playera Polo Minimalista de Punto',
      'Playera Supima de Manga Larga',
    ],
    prices: [399, 449, 499, 399, 449],
    images: [36908589, 37482328, 38452254, 9007809, 37011552],
    imagesMen: [
      3290886, 12781928, 8993329, 9157771, 11160573,
    ],
    descriptions: [
      'Jersey de algodón peinado de 220 g/m², corte regular, cuello ribeteado y costura hombro a hombro.',
      'Algodón de alta densidad, fit oversized, hombro caído y cuello acanalado con doble pespunte.',
      'Jersey compacto de algodón orgánico, corte boxy, manga amplia y bajo recto reforzado.',
      'Algodón peinado de tacto suave, silueta recta, cuello redondo y costuras laterales estables.',
      'Jersey heavy cotton de 240 g/m², corte oversized de estructura amplia, cuello firme y puntada doble en mangas.',
    ],
    menDescriptions: [
      'Jersey de algodón peinado de 240 g/m², corte recto, cuello rib reforzado y costura de hombro a hombro.',
      'Algodón Pima de fibra larga, fit oversized, hombro caído y doble pespunte en mangas y bajo.',
      'Jersey compacto de algodón, corte deportivo con manga raglán, paneles contrastantes y costuras reforzadas.',
      'Punto piqué de algodón mercerizado, corte polo regular, cuello estructurado y tapeta de dos botones.',
      'Algodón Supima de punto fino, silueta recta de manga larga, puños acanalados y costuras interiores cubiertas.',
    ],
  },
};
const PRODUCT_COLORS = {
  mujer: [
    'Beige Arena', 'Camel Tostado', 'Marfil Natural', 'Chocolate Amargo', 'Negro Ónix',
  ],
  hombre: [
    'Negro Grafito', 'Gris Ceniza', 'Azul Marino', 'Verde Bosque', 'Arena Mineral',
  ],
};
export const DEMO_PRODUCTS = Object.entries(DEMO_CATEGORIES).flatMap(([categoria, details]) =>
  ['mujer', 'hombre'].flatMap((genero) =>
    details.names.map((name, index) => {
      const itemName = genero === 'hombre' ? details.menNames[index] : name;
      const color = PRODUCT_COLORS[genero][index];
      const description = genero === 'hombre'
        ? details.menDescriptions[index]
        : details.descriptions[index];
      const imageId = genero === 'hombre' ? details.imagesMen[index] : details.images[index];
      return {
        id: `demo-${normalizeText(categoria).replace(/\s/g, '-')}-${genero}-${index + 1}`,
        nombre: itemName,
        descripcion: `${itemName} en tono ${color.toLowerCase()}. ${description}`,
        precio: details.prices[index],
        categoria,
        genero,
        color,
        materiales: details.material,
        stock: 10,
        es_a_medida: false,
        liquidacion_final: false,
        imagen_url: `https://images.pexels.com/photos/${imageId}/pexels-photo-${imageId}.jpeg?auto=compress&cs=tinysrgb&w=1200&h=1500&fit=crop`,
      };
    }),
  ),
);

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

function normalizeGender(value) {
  const gender = normalizeText(value);
  if (['hombre', 'hombres', 'masculino', 'masculina', 'male', 'man', 'men'].includes(gender)) {
    return 'hombre';
  }
  if (['mujer', 'mujeres', 'femenino', 'femenina', 'female', 'woman', 'women'].includes(gender)) {
    return 'mujer';
  }
  return gender;
}

function displayGender(value) {
  const gender = normalizeGender(value);
  return gender === 'hombre' ? 'Hombre' : gender === 'mujer' ? 'Mujer' : gender;
}

function productIdentity(product) {
  return [
    normalizeText(product.nombre),
    normalizeText(product.categoria),
    normalizeGender(product.genero),
  ].join('|');
}

function getDemoProductAliases(remoteProducts) {
  const remoteProductsByIdentity = new Map();
  for (const product of remoteProducts) {
    const identity = productIdentity(product);
    if (!remoteProductsByIdentity.has(identity)) {
      remoteProductsByIdentity.set(identity, []);
    }
    remoteProductsByIdentity.get(identity).push(String(product.id));
  }

  return Object.fromEntries(
    DEMO_PRODUCTS.flatMap((demoProduct) => {
      const remoteIds = remoteProductsByIdentity.get(productIdentity(demoProduct)) ?? [];
      const remoteId = remoteIds.find((id) => id === demoProduct.id) ?? remoteIds[0];
      return remoteId && remoteId !== demoProduct.id ? [[demoProduct.id, remoteId]] : [];
    }),
  );
}

function normalizeProduct(product, index) {
  const categoryDetails = DEMO_CATEGORIES[String(product.categoria ?? '')];
  return {
    id: String(product.id ?? `producto-${index}`),
    nombre: String(product.nombre ?? 'Prenda AMG'),
    descripcion: String(product.descripcion ?? ''),
    precio: Number.isFinite(Number(product.precio)) ? Number(product.precio) : 0,
    categoria: String(product.categoria ?? ''),
    genero: normalizeGender(product.genero),
    color: String(product.color ?? 'Color único'),
    materiales: String(product.materiales ?? categoryDetails?.material ?? 'Consulta la composición de esta prenda.'),
    stock: Number.isInteger(Number(product.stock)) && Number(product.stock) >= 0
      ? Number(product.stock)
      : 10,
    es_a_medida: Boolean(product.es_a_medida),
    liquidacion_final: Boolean(product.liquidacion_final),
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
  let catalogLoadRequest = 0;
  let storeState = favoritosCarrito.getSnapshot();
  let activeProductId = null;
  let savedFit = null;
  const authRequiredMessage = 'Por favor inicia sesión para usar tu carrito y favoritos.';
  const productDialog = makeElement('dialog', 'product-dialog');
  productDialog.setAttribute('aria-labelledby', 'product-dialog-title');
  document.body.append(productDialog);
  const cartToast = makeElement('div', 'cart-toast');
  cartToast.setAttribute('role', 'status');
  cartToast.setAttribute('aria-live', 'polite');
  cartToast.setAttribute('aria-atomic', 'true');
  cartToast.hidden = true;
  document.body.append(cartToast);
  let cartToastTimer;
  let cartToastHideTimer;

  productDialog.addEventListener('close', () => {
    if (cartToast.parentElement === productDialog) document.body.append(cartToast);
  });

  function updateCounters() {
    favoritesCount.textContent = String(storeState.favorites.size);
    cartCount.textContent = String(
      storeState.cart.reduce((total, item) => total + Number(item.quantity), 0),
    );
    const storeActionsReady =
      isAuthInitialized() && storeState.isReady && !storeState.error;
    favoritesToggle.disabled = !storeActionsReady;
    cartToggle.disabled = !storeActionsReady;
  }

  function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle('is-error', isError);
  }

  function requireAuthentication() {
    if (!isAuthInitialized()) {
      showFeedback('Estamos comprobando tu sesión. Inténtalo de nuevo en un momento.');
      return false;
    }
    if (isAuthenticated()) return true;
    openAuthDialog(authRequiredMessage);
    return false;
  }

  function showToast(message) {
    window.clearTimeout(cartToastTimer);
    window.clearTimeout(cartToastHideTimer);

    const icon = makeElement('span', 'cart-toast-icon', '✓');
    icon.setAttribute('aria-hidden', 'true');
    cartToast.replaceChildren(icon, makeElement('span', '', message));
    cartToast.hidden = false;
    (productDialog.open ? productDialog : document.body).append(cartToast);
    window.requestAnimationFrame(() => cartToast.classList.add('is-visible'));

    cartToastTimer = window.setTimeout(() => {
      cartToast.classList.remove('is-visible');
      cartToastHideTimer = window.setTimeout(() => {
        cartToast.hidden = true;
      }, 220);
    }, 2700);
  }

  function getSavedSize() {
    const profileId = getCurrentProfile()?.id;
    return savedFit && savedFit.userId === profileId ? savedFit.size : null;
  }

  function canAddProductToCart(product, size) {
    const currentQuantity = storeState.cart.find(
      (item) => item.productId === product.id && item.size === size,
    )?.quantity ?? 0;
    return product.stock > currentQuantity;
  }

  window.addEventListener('amg:toast', (event) => {
    const message = event.detail?.message;
    if (typeof message === 'string' && message.trim()) showToast(message);
  });

  function showProductDetails(product, opener) {
    activeProductId = product.id;
    const content = makeElement('div', 'product-dialog-content');
    const closeButton = makeElement('button', 'product-dialog-close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Cerrar detalle');
    closeButton.addEventListener('click', () => productDialog.close());

    const imageWrap = makeElement('div', 'product-dialog-image-wrap');
    const image = makeElement('img', 'product-dialog-image');
    image.alt = product.nombre;
    image.loading = 'eager';
    image.addEventListener('error', () => {
      image.hidden = true;
      imagePlaceholder.hidden = false;
      imageWrap.classList.add('has-image-error');
    }, { once: true });
    const imagePlaceholder = makeElement('span', 'product-image-placeholder', 'AMG');
    imagePlaceholder.hidden = true;
    imageWrap.append(image, imagePlaceholder);
    try {
      const imageUrl = new URL(product.imagen_url, window.location.origin);
      if (['http:', 'https:'].includes(imageUrl.protocol)) {
        imageUrl.searchParams.set('w', '1800');
        image.src = imageUrl.href;
      } else {
        image.hidden = true;
        imagePlaceholder.hidden = false;
        imageWrap.classList.add('has-image-error');
      }
    } catch (error) {
      console.warn(`URL de imagen inválida para "${product.nombre}".`, error);
      image.hidden = true;
      imagePlaceholder.hidden = false;
      imageWrap.classList.add('has-image-error');
    }

    const information = makeElement('div', 'product-dialog-information');
    const title = makeElement('h2', 'product-dialog-title', product.nombre);
    title.id = 'product-dialog-title';
    information.append(
      makeElement('p', 'eyebrow', `${displayGender(product.genero)} · ${product.categoria}`),
      title,
      makeElement('p', 'product-dialog-price', currencyFormatter.format(product.precio)),
      makeElement('p', 'product-dialog-description', product.descripcion),
      makeElement('h3', 'product-dialog-label', 'Materiales'),
      makeElement('p', 'product-dialog-materials', product.materiales),
    );
    if (product.stock <= 0) {
      information.append(makeElement('p', 'product-stock-warning', 'Agotado / Sin piezas'));
    }

    const sizeLabel = makeElement('label', 'product-dialog-label', 'Talla tradicional');
    const sizeSelect = makeElement('select', 'product-dialog-size');
    sizeSelect.setAttribute('aria-label', 'Seleccionar talla tradicional');
    const savedSize = getSavedSize();
    [
      ['S', 'Chica (S)'],
      ['M', 'Mediana (M)'],
      ['L', 'Grande (L)'],
      ['XL', 'Extragrande (XL)'],
    ].forEach(([value, label]) => {
      const option = makeElement('option', '', label);
      option.value = value;
      if (value === (savedSize ?? 'M')) option.selected = true;
      sizeSelect.append(option);
    });
    sizeLabel.append(sizeSelect);
    const sizeRecommendation = makeElement(
      'p',
      'product-size-recommendation',
      FITTING_SIZE_NOTICE,
    );
    sizeRecommendation.hidden = !savedSize;
    sizeSelect.addEventListener('change', () => {
      sizeRecommendation.hidden = !savedSize || sizeSelect.value !== savedSize;
      addButton.disabled =
        !canAddProductToCart(product, sizeSelect.value)
        || !isAuthInitialized()
        || !storeState.isReady
        || Boolean(storeState.error);
    });

    const actions = makeElement('div', 'product-dialog-actions');
    const addButton = makeElement('button', 'add-to-cart-button', 'Agregar al Carrito');
    addButton.type = 'button';
    addButton.dataset.modalAction = 'add-to-cart';
    if (product.stock <= 0) addButton.textContent = 'Agotado';
    addButton.disabled =
      !canAddProductToCart(product, sizeSelect.value)
      || !isAuthInitialized()
      || !storeState.isReady
      || Boolean(storeState.error);

    const favoriteButton = makeElement(
      'button',
      'product-dialog-favorite',
      storeState.favorites.has(product.id) ? 'Quitar de Favoritos' : 'Añadir a Favoritos',
    );
    favoriteButton.type = 'button';
    favoriteButton.dataset.modalAction = 'favorite';
    favoriteButton.disabled =
      !isAuthInitialized() || !storeState.isReady || Boolean(storeState.error);

    const fittingButton = makeElement(
      'button',
      'product-dialog-fitting',
      'Probar esta prenda en el Probador Virtual 3D',
    );
    fittingButton.type = 'button';
    fittingButton.addEventListener('click', () => {
      productDialog.close();
      document.querySelector('#probador').scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    });

    actions.append(addButton, favoriteButton);
    information.append(sizeLabel, sizeRecommendation, actions, fittingButton);
    content.append(imageWrap, information, closeButton);
    productDialog.replaceChildren(content);
    productDialog.showModal();
    if (savedSize) showToast(FITTING_SIZE_NOTICE);
    productDialog.addEventListener('close', () => opener?.focus(), { once: true });
  }

  function createProductCard(product) {
    const card = makeElement('article', 'product-card');
    card.tabIndex = 0;
    card.setAttribute('aria-label', `Ver detalles de ${product.nombre}`);
    const imageWrap = makeElement('div', 'product-image-wrap');
    const isOutOfStock = product.stock <= 0;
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
    favoriteButton.disabled =
      !isAuthInitialized() || !storeState.isReady || Boolean(storeState.error);
    favoriteButton.setAttribute('aria-pressed', String(storeState.favorites.has(product.id)));
    favoriteButton.setAttribute(
      'aria-label',
      `${storeState.favorites.has(product.id) ? 'Quitar de' : 'Agregar a'} favoritos: ${product.nombre}`,
    );

    const category = makeElement('span', 'product-category', product.categoria);
    imageWrap.append(image, placeholder, favoriteButton, category);
    if (isOutOfStock) {
      imageWrap.append(makeElement('span', 'product-stock-badge', 'Agotado / Sin piezas'));
    }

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
    const savedSize = getSavedSize();
    for (const size of STANDARD_SIZES) {
      const option = makeElement('option', '', size);
      option.value = size;
      if (size === (savedSize ?? 'M')) option.selected = true;
      sizeSelect.append(option);
    }
    sizeLabel.append(sizeSelect);

    const addButton = makeElement('button', 'add-to-cart-button', 'Agregar al carrito');
    addButton.type = 'button';
    addButton.dataset.action = 'add-to-cart';
    if (isOutOfStock) addButton.textContent = 'Agotado';
    const updateAddButton = () => {
      addButton.disabled =
        !canAddProductToCart(product, sizeSelect.value)
        || !isAuthInitialized()
        || !storeState.isReady
        || Boolean(storeState.error);
    };
    sizeSelect.addEventListener('change', updateAddButton);
    updateAddButton();

    const sizeLink = makeElement('a', 'calculate-size-link', 'Calcular mi talla');
    sizeLink.href = '#probador';
    actions.append(sizeLabel, addButton, sizeLink);

    card.dataset.productId = product.id;
    card.append(imageWrap, details, actions);
    return card;
  }

  function getVisibleProducts() {
    const query = normalizeText(searchInput.value);
    const selectedGender = normalizeGender(activeGender);
    return products.filter((product) => {
      const matchesGender =
        activeGender === 'Todo' || normalizeGender(product.genero) === selectedGender;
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

  window.addEventListener('amg:fitting-size', (event) => {
    const { userId, size } = event.detail ?? {};
    savedFit = typeof userId === 'string' && STANDARD_SIZES.includes(size)
      ? { userId, size }
      : null;
    if (productsLoaded) renderProducts();
  });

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
      const productLink = makeElement('button', 'cart-item-product-link');
      productLink.type = 'button';
      if (product) {
        productLink.dataset.cartProductId = product.id;
        productLink.setAttribute('aria-label', `Ver detalles de ${productName}`);

        const thumbnail = makeElement('img', 'cart-item-image');
        thumbnail.alt = '';
        thumbnail.loading = 'lazy';
        thumbnail.addEventListener('error', () => {
          thumbnail.hidden = true;
        }, { once: true });
        try {
          const imageUrl = new URL(product.imagen_url, window.location.origin);
          if (['http:', 'https:'].includes(imageUrl.protocol)) {
            thumbnail.src = imageUrl.href;
          } else {
            thumbnail.hidden = true;
          }
        } catch (error) {
          console.warn(`URL de imagen inválida para "${productName}".`, error);
          thumbnail.hidden = true;
        }
        productLink.append(thumbnail);
      } else {
        productLink.disabled = true;
      }

      productLink.append(makeElement('span', 'cart-item-name', productName));

      const details = makeElement('div', 'cart-item-details');
      details.append(
        productLink,
        makeElement('p', 'cart-item-size', `Talla ${item.size}`),
      );

      if (product) {
        const lineTotal = product.precio * item.quantity;
        total += lineTotal;
        hasPrices = true;
        const pricing = makeElement('div', 'cart-item-pricing');
        pricing.append(
          makeElement('span', 'cart-item-unit-price', `${currencyFormatter.format(product.precio)} c/u`),
          makeElement('strong', 'cart-item-subtotal', currencyFormatter.format(lineTotal)),
        );
        details.append(pricing);
      }

      const controls = makeElement('div', 'cart-item-controls');
      const quantityControls = makeElement('div', 'cart-quantity-controls');
      quantityControls.setAttribute('aria-label', `Cantidad de ${productName}`);
      const decreaseButton = makeElement('button', 'cart-quantity-button', '−');
      decreaseButton.type = 'button';
      decreaseButton.dataset.cartQuantityChange = '-1';
      decreaseButton.dataset.cartProductId = item.productId;
      decreaseButton.dataset.cartSize = item.size;
      decreaseButton.disabled = item.quantity <= 1 || !storeState.isReady || Boolean(storeState.error);
      decreaseButton.setAttribute('aria-label', `Reducir cantidad de ${productName}`);
      const quantity = makeElement('span', 'cart-quantity', String(item.quantity));
      quantity.setAttribute('aria-live', 'polite');
      const increaseButton = makeElement('button', 'cart-quantity-button', '+');
      increaseButton.type = 'button';
      increaseButton.dataset.cartQuantityChange = '1';
      increaseButton.dataset.cartProductId = item.productId;
      increaseButton.dataset.cartSize = item.size;
      increaseButton.disabled =
        !product
        || item.quantity >= product.stock
        || !storeState.isReady
        || Boolean(storeState.error);
      increaseButton.setAttribute('aria-label', `Aumentar cantidad de ${productName}`);
      quantityControls.append(decreaseButton, quantity, increaseButton);

      const removeButton = makeElement('button', 'text-button cart-remove-button', 'Eliminar');
      removeButton.type = 'button';
      removeButton.dataset.removeCartProductId = item.productId;
      removeButton.dataset.removeCartSize = item.size;
      removeButton.disabled = !storeState.isReady || Boolean(storeState.error);
      controls.append(quantityControls, removeButton);
      details.append(controls);
      if (product && item.quantity > product.stock) {
        details.append(makeElement(
          'p',
          'cart-stock-warning',
          `Solo hay ${product.stock} pieza${product.stock === 1 ? '' : 's'} disponible${product.stock === 1 ? '' : 's'}. Ajusta la cantidad para continuar.`,
        ));
      }
      row.append(details);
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

      const checkoutButton = makeElement('button', 'checkout-button', 'Proceder al pago');
      checkoutButton.type = 'button';
      checkoutButton.dataset.cartAction = 'checkout';
      checkoutButton.disabled =
        !storeState.isReady
        || Boolean(storeState.error)
        || !storeState.cart.every((item) => {
          const product = products.find((entry) => entry.id === item.productId);
          return product && item.quantity <= product.stock;
        });
      content.push(checkoutButton);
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
    if (!requireAuthentication()) return;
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
    if (!action) {
      if (event.target.closest('a, select, button')) return;
      const card = event.target.closest('.product-card');
      if (!card) return;
      const product = products.find((item) => item.id === card.dataset.productId);
      if (product) showProductDetails(product, card);
      return;
    }

    const card = action.closest('.product-card');
    if (!card) return;
    const product = products.find((item) => item.id === card.dataset.productId);
    if (!product) return;
    if (!requireAuthentication()) return;

    action.disabled = true;
    try {
      if (action.dataset.action === 'favorite') {
        const isFavorite = await favoritosCarrito.toggleFavorite(product.id);
        if (isFavorite) showToast('¡Prenda agregada a favoritos con éxito!');
        else showFeedback('Prenda eliminada de Favoritos.');
      } else if (action.dataset.action === 'add-to-cart') {
        const selectedSize = card.querySelector('.product-size').value;
        if (!canAddProductToCart(product, selectedSize)) {
          throw new Error('No hay existencias disponibles para la cantidad solicitada.');
        }
        await favoritosCarrito.addToCart(product.id, selectedSize);
        const sizeNotice = selectedSize === getSavedSize()
          ? `${FITTING_SIZE_NOTICE} ¡Prenda agregada al carrito con éxito!`
          : '¡Prenda agregada al carrito con éxito!';
        showToast(sizeNotice);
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

  grid.addEventListener('keydown', (event) => {
    if (!['Enter', ' '].includes(event.key) || !(event.target instanceof HTMLElement)) return;
    if (!event.target.classList.contains('product-card')) return;
    event.preventDefault();
    const product = products.find((item) => item.id === event.target.dataset.productId);
    if (product) showProductDetails(product, event.target);
  });

  productDialog.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target === productDialog) {
      productDialog.close();
      return;
    }
    const action = event.target.closest('[data-modal-action]');
    if (!action || !activeProductId) return;
    const product = products.find((item) => item.id === activeProductId);
    if (!product) return;
    if (!requireAuthentication()) return;

    action.disabled = true;
    try {
      if (action.dataset.modalAction === 'favorite') {
        const isFavorite = await favoritosCarrito.toggleFavorite(product.id);
        if (isFavorite) showToast('¡Prenda agregada a favoritos con éxito!');
        else showFeedback('Prenda eliminada de Favoritos.');
        action.textContent = isFavorite ? 'Quitar de Favoritos' : 'Añadir a Favoritos';
      } else {
        const selectedSize = productDialog.querySelector('.product-dialog-size').value;
        if (!canAddProductToCart(product, selectedSize)) {
          throw new Error('No hay existencias disponibles para la cantidad solicitada.');
        }
        await favoritosCarrito.addToCart(product.id, selectedSize);
        const sizeNotice = selectedSize === getSavedSize()
          ? `${FITTING_SIZE_NOTICE} ¡Prenda agregada al carrito con éxito!`
          : '¡Prenda agregada al carrito con éxito!';
        showToast(sizeNotice);
      }
    } catch (error) {
      console.error('No se pudo actualizar Favoritos o Carrito.', error);
      showFeedback(
        `No se pudo guardar el cambio. ${error.message ?? 'Inténtalo de nuevo.'}`,
        true,
      );
    } finally {
      action.disabled =
        !isAuthInitialized() || !storeState.isReady || Boolean(storeState.error);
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
    if (!requireAuthentication()) return;
    const isOpen = cartPanel.hidden;
    setPanelOpen(cartPanel, cartToggle, isOpen);
    if (isOpen) renderCart();
  });

  document.querySelector('#cart-close').addEventListener('click', () => {
    setPanelOpen(cartPanel, cartToggle, false);
  });

  cartContent.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return;
    const checkoutButton = event.target.closest('[data-cart-action="checkout"]');
    if (checkoutButton) {
      if (!requireAuthentication()) return;
      const items = storeState.cart.map((item) => {
        const product = products.find((entry) => entry.id === item.productId);
        if (!product) return null;
        return {
          productoId: product.id,
          nombre: product.nombre,
          talla: item.size,
          cantidad: item.quantity,
          precioUnitario: product.precio,
          esAMedida: product.es_a_medida,
          liquidacionFinal: product.liquidacion_final,
        };
      });
      if (items.some((item) => !item)) {
        showFeedback('Hay un artículo del carrito que no se pudo identificar. Actualiza el catálogo e inténtalo de nuevo.', true);
        return;
      }

      window.dispatchEvent(new CustomEvent('amg:checkout-open', {
        detail: { items },
      }));
      return;
    }

    const detailsButton = event.target.closest('[data-cart-product-id]:not([data-cart-quantity-change])');
    if (detailsButton) {
      const product = products.find((entry) => entry.id === detailsButton.dataset.cartProductId);
      if (!product) return;
      setPanelOpen(cartPanel, cartToggle, false);
      showProductDetails(product, cartToggle);
      return;
    }

    const removeButton = event.target.closest('[data-remove-cart-product-id]');
    const quantityButton = event.target.closest('[data-cart-quantity-change]');
    if (!removeButton && !quantityButton) return;
    if (!requireAuthentication()) return;
    const action = removeButton ?? quantityButton;
    action.disabled = true;
    try {
      if (removeButton) {
        await favoritosCarrito.removeFromCart(
          removeButton.dataset.removeCartProductId,
          removeButton.dataset.removeCartSize,
        );
        const destination = storeState.isAuthenticated ? 'tu cuenta' : 'este dispositivo';
        showFeedback(`Prenda eliminada del carrito en ${destination}.`);
      } else {
        const productId = quantityButton.dataset.cartProductId;
        const size = quantityButton.dataset.cartSize;
        const item = storeState.cart.find(
          (entry) => entry.productId === productId && entry.size === size,
        );
        if (!item) throw new Error('No se encontró el artículo del carrito.');
        const nextQuantity = item.quantity + Number(quantityButton.dataset.cartQuantityChange);
        const product = products.find((entry) => entry.id === productId);
        if (nextQuantity > 0 && product && nextQuantity > product.stock) {
          throw new Error(`Solo hay ${product.stock} pieza${product.stock === 1 ? '' : 's'} disponible${product.stock === 1 ? '' : 's'}.`);
        }
        await favoritosCarrito.updateCartQuantity(productId, size, nextQuantity);
        showFeedback('Cantidad del carrito actualizada.');
      }
    } catch (error) {
      console.error('No se pudo actualizar el carrito.', error);
      showFeedback(
        `No se pudo actualizar el carrito. ${error.message ?? 'Inténtalo de nuevo.'}`,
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

  window.addEventListener('amg:auth-state', (event) => {
    const authState = event.detail;
    if (!authState?.ready) return;

    updateCounters();
    if (!authState.profile) {
      favoritesOnly = false;
      favoritesToggle.setAttribute('aria-pressed', 'false');
      favoritesToggle.setAttribute('aria-label', 'Mostrar favoritos');
      favoritesToggle.classList.remove('is-active');
      setPanelOpen(cartPanel, cartToggle, false);
    }

    if (productsLoaded) renderProducts();
    if (!cartPanel.hidden) renderCart();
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
          getDemoProductAliases(data),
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

  async function refreshProducts() {
    const request = ++catalogLoadRequest;
    grid.setAttribute('aria-busy', 'true');
    try {
      const loadedProducts = await loadProducts();
      if (request !== catalogLoadRequest) return;
      products = loadedProducts;
      productsLoaded = true;
      renderProducts();
      if (!cartPanel.hidden) renderCart();
    } catch (error) {
      console.error('No se pudo inicializar el catálogo.', error);
      if (request !== catalogLoadRequest) return;
      products = DEMO_PRODUCTS.map(normalizeProduct);
      sourceLabel = 'prendas de demostración · error al preparar el catálogo';
      favoritosCarrito.setCatalogProductIds([], false);
      productsLoaded = true;
      renderProducts();
    }
  }

  window.addEventListener('amg:products-updated', () => {
    void refreshProducts();
  });

  if (supabase) {
    supabase
      .channel('amg-product-catalog')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'productos' },
        () => {
          void refreshProducts();
        },
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error(`El canal de actualización del catálogo terminó con estado ${status}.`);
        }
      });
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
  void refreshProducts();
}

initializeCatalog();
