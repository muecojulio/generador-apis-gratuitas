"use strict";

/**
 * Catálogo de APIs públicas que se descubre en un repositorio público de
 * GitHub: `public-apis/public-apis` (licencia MIT).
 *
 * Ese repositorio mantiene una tabla por categoría con el nombre, la
 * descripción y si la API pide clave (`Auth`) o no. Aquí se lee su README,
 * se queda solo con las filas **sin clave, con HTTPS**, y se guardan en una
 * caché de 24 horas.
 *
 * Si GitHub no responde (sin red, límite de peticiones, cambio de formato),
 * se usa `catalogos/fuentes-publicas.json`: una copia congelada y revisada que viaja
 * dentro de la función. El taller nunca se queda sin catálogo.
 *
 * La copia se regenera con:  npm run fuentes
 */

const cache = require("./cache");

// Ruta literal a propósito: así Vercel empaqueta la copia dentro de la función.
// Si todavía no existe (primer arranque del taller), se sigue con la lista vacía.
let snapshot = { fuentes: [] };
try {
  snapshot = require("../catalogos/fuentes-publicas.json");
} catch {
  snapshot = { fuentes: [] };
}

const REPOSITORIO = "public-apis/public-apis";
const ORIGEN = "https://github.com/" + REPOSITORIO;
const LICENCIA = "MIT";
const RUTA_API = "https://api.github.com/repos/" + REPOSITORIO + "/contents/README.md";
const TTL = 24 * 60 * 60 * 1000;
const TIMEOUT = Math.max(1500, Number(process.env.TALLER_GITHUB_MS) || 6000);

/** Categorías del README, en español, para mostrarlas en la página. */
const CATEGORIAS_ES = Object.freeze({
  Animals: "Animales",
  Anime: "Anime",
  "Anti-Malware": "Antimalware",
  "Art & Design": "Arte y diseño",
  Blockchain: "Blockchain",
  Books: "Libros",
  Business: "Negocios",
  Calendar: "Calendario",
  "Cloud Storage & File Sharing": "Nube y archivos",
  Cryptocurrency: "Criptomonedas",
  "Currency Exchange": "Divisas",
  "Data Validation": "Validación de datos",
  Development: "Desarrollo",
  Dictionaries: "Diccionarios",
  "Documents & Productivity": "Documentos",
  Email: "Correo",
  Entertainment: "Entretenimiento",
  Environment: "Medio ambiente",
  Finance: "Finanzas",
  "Food & Drink": "Comida y bebida",
  "Games & Comics": "Juegos y cómics",
  Geocoding: "Geocodificación",
  Government: "Gobierno",
  Health: "Salud",
  Jobs: "Empleo",
  "Machine Learning": "Aprendizaje automático",
  Music: "Música",
  News: "Noticias",
  "Open Data": "Datos abiertos",
  "Open Source Projects": "Proyectos abiertos",
  Patent: "Patentes",
  Personality: "Personalidad",
  Phone: "Teléfono",
  Photography: "Fotografía",
  Programming: "Programación",
  "Science & Math": "Ciencia y matemáticas",
  Security: "Seguridad",
  Shopping: "Compras",
  Social: "Social",
  "Sports & Fitness": "Deporte",
  "Test Data": "Datos de prueba",
  "Text Analysis": "Análisis de texto",
  Tracking: "Rastreo",
  Transportation: "Transporte",
  "URL Shorteners": "Acortadores",
  Vehicle: "Vehículos",
  Video: "Vídeo",
  Weather: "Clima",
});

function categoriaEs(nombre) {
  return CATEGORIAS_ES[nombre] || nombre;
}

let fetchActual = typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null;

/** Solo para pruebas: sustituye la red por una función falsa. */
function fijarFetch(fn) {
  fetchActual = fn || null;
}

function limpiarCelda(texto) {
  return String(texto == null ? "" : texto)
    .replace(/`/g, "")
    .replace(/\\\|/g, "|")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Lee el markdown del repositorio y devuelve solo las APIs sin clave.
 * @param {string} markdown
 * @returns {{fuentes: Array<object>, total: number, categorias: string[]}}
 */
function parsear(markdown) {
  const lineas = String(markdown || "").split(/\r?\n/);
  const fuentes = [];
  const vistos = new Set();
  const categorias = new Set();
  let categoria = "";

  for (const linea of lineas) {
    const titulo = linea.match(/^###\s+(.+?)\s*$/);
    if (titulo) {
      categoria = limpiarCelda(titulo[1]);
      continue;
    }
    if (!linea.startsWith("| [") && !linea.startsWith("|  [")) continue;
    const celdas = linea.split("|").slice(1, -1);
    if (celdas.length < 5) continue;
    const enlace = celdas[0].match(/\[([^\]]+)\]\(([^)\s]+)\)/);
    if (!enlace) continue;
    const nombre = limpiarCelda(enlace[1]);
    const url = enlace[2].trim();
    const descripcion = limpiarCelda(celdas[1]);
    const auth = limpiarCelda(celdas[2]).toLowerCase();
    const https = limpiarCelda(celdas[3]).toLowerCase();
    const cors = limpiarCelda(celdas[4]).toLowerCase();
    if (auth !== "no" || https !== "yes") continue;
    if (!/^https:\/\//i.test(url)) continue;
    const clave = url.replace(/\/+$/, "").toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    if (categoria) categorias.add(categoria);
    fuentes.push({
      nombre,
      descripcion,
      categoria: categoria || "Varias",
      url,
      cors: cors === "yes",
    });
  }

  return { fuentes, total: fuentes.length, categorias: [...categorias].sort() };
}

function instantanea() {
  const datos = snapshot && typeof snapshot === "object" ? snapshot : {};
  return {
    origen: datos.origen || ORIGEN,
    licencia: datos.licencia || LICENCIA,
    actualizado: datos.actualizado || "",
    enVivo: false,
    total: Number(datos.total) || (Array.isArray(datos.fuentes) ? datos.fuentes.length : 0),
    categorias: Array.isArray(datos.categorias) ? datos.categorias : [],
    fuentes: Array.isArray(datos.fuentes) ? datos.fuentes : [],
  };
}

async function desdeGitHub() {
  if (!fetchActual) throw new Error("sin red");
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TIMEOUT);
  try {
    const cabeceras = {
      Accept: "application/vnd.github+json",
      "User-Agent": "generador-apis-gratuitas",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (process.env.GITHUB_PAT) cabeceras.Authorization = "Bearer " + process.env.GITHUB_PAT;
    const respuesta = await fetchActual(RUTA_API, { headers: cabeceras, signal: control.signal });
    if (!respuesta.ok) throw new Error("GitHub respondió " + respuesta.status);
    const json = await respuesta.json();
    if (!json || !json.content) throw new Error("GitHub no devolvió el README");
    const texto = Buffer.from(json.content, json.encoding === "base64" ? "base64" : "utf8").toString("utf8");
    const leido = parsear(texto);
    if (!leido.total) throw new Error("el README no trajo APIs sin clave");
    return {
      origen: ORIGEN,
      licencia: LICENCIA,
      actualizado: new Date().toISOString(),
      enVivo: true,
      total: leido.total,
      categorias: leido.categorias,
      fuentes: leido.fuentes,
    };
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Catálogo descubierto. Nunca lanza: si falla GitHub, devuelve la copia local.
 * @param {{forzar?: boolean}} [opciones]
 */
async function descubrir(opciones) {
  const config = opciones || {};
  if (config.forzar) cache.borrar("github:public-apis");
  try {
    return await cache.recordar("github:public-apis", TTL, async () => {
      try {
        return await desdeGitHub();
      } catch (error) {
        const copia = instantanea();
        copia.aviso = "No pude leer GitHub (" + ((error && error.message) || error) + "). Uso la copia local.";
        return copia;
      }
    });
  } catch {
    return instantanea();
  }
}

const indicesCatalogo = new WeakMap();

function sinAcentosSimple(texto) {
  return String(texto == null ? "" : texto)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function indiceDeCatalogo(catalogo) {
  if (!catalogo || typeof catalogo !== "object") return null;
  let guardado = indicesCatalogo.get(catalogo);
  if (guardado) return guardado;
  const lista = Array.isArray(catalogo.fuentes) ? catalogo.fuentes : [];
  const porCategoria = new Map();
  const textos = new Map();

  for (const fuente of lista) {
    if (!fuente || typeof fuente !== "object") continue;
    const catIngles = sinAcentosSimple(fuente.categoria || "");
    const catEsp = sinAcentosSimple(categoriaEs(fuente.categoria || ""));
    for (const claveCat of new Set([catIngles, catEsp])) {
      if (!claveCat) continue;
      let cubeta = porCategoria.get(claveCat);
      if (!cubeta) {
        cubeta = [];
        porCategoria.set(claveCat, cubeta);
      }
      cubeta.push(fuente);
    }
    textos.set(
      fuente,
      sinAcentosSimple(
        (fuente.nombre || "") +
          " " +
          (fuente.descripcion || "") +
          " " +
          (fuente.categoria || "") +
          " " +
          categoriaEs(fuente.categoria || "")
      )
    );
  }
  guardado = { porCategoria, textos };
  indicesCatalogo.set(catalogo, guardado);
  return guardado;
}

/** Filtra y recorta el catálogo descubierto para una respuesta HTTP usando su índice en memoria. */
function muestra(catalogo, opciones) {
  const config = opciones || {};
  const limite = Math.min(200, Math.max(0, Number(config.limite === undefined ? 60 : config.limite) || 0));
  const categoria = sinAcentosSimple(String(config.categoria || "").trim());
  const buscar = sinAcentosSimple(String(config.buscar || "").trim());
  const indice = indiceDeCatalogo(catalogo);
  let lista = Array.isArray(catalogo && catalogo.fuentes) ? catalogo.fuentes : [];

  if (categoria) {
    lista = (indice && indice.porCategoria.get(categoria)) || [];
  }
  if (buscar) {
    lista = lista.filter((fuente) => {
      const precalculado = indice && indice.textos.get(fuente);
      return precalculado !== undefined
        ? precalculado.includes(buscar)
        : sinAcentosSimple(fuente.nombre + " " + fuente.descripcion + " " + fuente.categoria).includes(buscar);
    });
  }
  return {
    total: lista.length,
    limite,
    categorias: [...new Set(lista.map((fuente) => fuente.categoria))].sort().map((nombre) => ({
      nombre,
      etiqueta: categoriaEs(nombre),
    })),
    fuentes: limite
      ? lista.slice(0, limite).map((fuente) => {
          const descripcionEs = traducirDescripcion(fuente.descripcion);
          return {
            ...fuente,
            categoriaEs: categoriaEs(fuente.categoria),
            ...(descripcionEs && descripcionEs !== fuente.descripcion ? { descripcionEs } : {}),
          };
        })
      : [],
  };
}


/**
 * Descripciones en español sin red ni claves: el catálogo viene en inglés,
 * así que se traduce con frases frecuentes y un diccionario terminológico
 * del dominio. Los nombres propios y las siglas (Bitcoin, JSON) quedan tal
 * cual. Si nada se puede traducir, se devuelve el texto original y la
 * página muestra la descripción tal como venía.
 */
const FRASES_ES = [
  [/\bus\s+government\b/gi, "del gobierno de EE. UU."],
  [/\buk\s+government\b/gi, "del gobierno del Reino Unido"],
  [/\bstock\s+exchange\b/gi, "bolsa de valores"],
  [/\bstock\s+market\b/gi, "la bolsa"],
  [/\bstock\s+prices?\b/gi, "precios de las acciones"],
  [/\bstock\s+photos?\b/gi, "fotos de stock"],
  [/\bdue\s+to\b/gi, "debido a"],
  [/^live\s+(.+)$/i, "$1 en vivo"],
  [/^free\s+(.+)$/i, "$1 gratis"],
  [/^random\s+(.+)$/i, "$1 al azar"],
  [/^get\s+(.+)$/i, "Obtener $1"],
  [/^search\s+(?:the\s+|for\s+)?(.+)$/i, "Buscar $1"],
  [/^api\s+for\s+(.+)$/i, "API para $1"],
  [/(.+?)\s+api$/i, "API de $1"],
];

const TERMINOS_ES = Object.freeze({
  and: "y", or: "o", of: "de", for: "para", with: "con", from: "de", by: "por",
  to: "a", in: "en", on: "en", per: "por", via: "vía", about: "sobre", as: "como",
  across: "en todo", any: "cualquier", each: "cada", every: "cada",
  the: "", a: "", an: "", all: "",
  free: "gratis", open: "abierto", public: "público", official: "oficial",
  live: "en vivo", real: "real", daily: "diario", random: "aleatorio",
  simple: "simple", new: "nuevo", more: "más", us: "EE. UU.", uk: "Reino Unido",
  data: "datos", information: "información", prices: "precios", price: "precio",
  rates: "tasas", rate: "tasa", history: "historial", market: "mercado",
  markets: "mercados", codes: "códigos", code: "código", status: "estado",
  images: "imágenes", image: "imagen", pictures: "fotos", picture: "foto",
  photos: "fotos", photo: "foto", address: "dirección", addresses: "direcciones",
  state: "estado", states: "estados", country: "país", countries: "países",
  city: "ciudad", cities: "ciudades", quotes: "cotizaciones", quote: "cotización",
  records: "registros", record: "registro", weather: "clima", forecast: "pronóstico",
  languages: "idiomas", language: "idioma", database: "base de datos",
  domain: "dominio", domains: "dominios", service: "servicio", services: "servicios",
  checks: "verificaciones", name: "nombre", names: "nombres", tax: "impuestos",
  fees: "tarifas", fee: "tarifa", statistics: "estadísticas", day: "día",
  days: "días", date: "fecha", dates: "fechas", time: "hora", times: "horarios",
  year: "año", years: "años", company: "empresa", companies: "empresas",
  conversion: "conversión", holidays: "días festivos", holiday: "día festivo",
  news: "noticias", facts: "datos curiosos", fact: "dato", server: "servidor",
  servers: "servidores", metadata: "metadatos", cost: "costo", costs: "costos",
  providers: "proveedores", provider: "proveedor", jobs: "empleos", job: "empleo",
  government: "gobierno", source: "fuente", sources: "fuentes",
  search: "buscar", get: "obtener", generate: "genera", convert: "convierta",
  provides: "ofrece", provide: "ofrecer", access: "acceso", game: "juego",
  games: "juegos", email: "correo", agents: "agentes", agent: "agente",
  key: "clave", keys: "claves", text: "texto", exchange: "intercambio",
  world: "mundial", global: "global", local: "local", national: "nacional",
  regions: "regiones", region: "región", sports: "deportes", sport: "deporte",
  football: "fútbol", soccer: "fútbol", movie: "película", movies: "películas",
  music: "música", books: "libros", book: "libro", animals: "animales",
  animal: "animal", dogs: "perros", dog: "perro", cats: "gatos", cat: "gato",
  health: "salud", food: "comida", recipe: "receta", recipes: "recetas",
  travel: "viajes", flights: "vuelos", flight: "vuelo", hotels: "hoteles",
  coins: "monedas", coin: "moneda", currency: "moneda", currencies: "divisas",
  response: "respuesta", crypto: "cripto",
  cryptocurrency: "criptomonedas", article: "artículo", articles: "artículos",
  user: "usuario", users: "usuarios", profile: "perfil", profiles: "perfiles",
  account: "cuenta", accounts: "cuentas", security: "seguridad",
  vehicles: "vehículos", vehicle: "vehículo", cars: "autos", car: "auto",
  place: "lugar", places: "lugares", location: "ubicación", locations: "ubicaciones",
  map: "mapa", maps: "mapas", route: "ruta", routes: "rutas",
  temperature: "temperatura", temperatures: "temperaturas", air: "aire",
  quality: "calidad", earthquakes: "sismos", earthquake: "sismo",
  collection: "colección", breed: "raza", breeds: "razas", median: "mediana",
  lifespans: "esperanza de vida", conditions: "condiciones", based: "basado",
  species: "especies", check: "verifica", no: "sin", plus: "más", read: "lee",
  lookup: "consulta", geolocation: "geolocalización", model: "modelo",
  english: "inglés", own: "propio", chain: "cadena", endpoints: "rutas",
  research: "investigación", links: "enlaces", format: "formato",
  datasets: "conjuntos de datos", bank: "banco", static: "estático",
  stats: "estadísticas", scores: "puntajes", rules: "reglas",
  multiple: "múltiples", find: "encuentra", network: "red", file: "archivo",
  files: "archivos", estimates: "estimaciones", brazilian: "brasileño",
  indian: "indio", trades: "operaciones", first: "primer", page: "página",
  pages: "páginas", keyless: "sin clave", tools: "herramientas",
  tool: "herramienta", verified: "verificado", list: "lista", lists: "listas",
  limits: "límites", limit: "límite", risk: "riesgo", index: "índice",
  historical: "histórico", cloud: "nube", fake: "falso", login: "inicio de sesión",
  one: "uno", is: "", its: "", "open-source": "de código abierto",
  "real-time": "en tiempo real",
});

/**
 * Traduce una descripción del catálogo (en inglés) al español con las frases
 * y el diccionario anteriores. Devuelve el texto original si no aplicó nada.
 * @param {string} texto
 * @returns {string}
 */
function traducirDescripcion(texto) {
  const original = String(texto || "").replace(/\s+/g, " ").trim();
  if (!original) return "";
  let salida = original;
  for (const [patron, reemplazo] of FRASES_ES) {
    salida = salida.replace(patron, reemplazo);
  }
  const partes = [];
  for (const token of salida.split(" ")) {
    const coincidencia = token.match(/^(\W*)(.*?)(\W*)$/);
    const base = coincidencia ? coincidencia[2] : token;
    const clave = base.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(TERMINOS_ES, clave)) {
      const traduccion = TERMINOS_ES[clave];
      if (traduccion) partes.push((coincidencia ? coincidencia[1] : "") + traduccion + (coincidencia ? coincidencia[3] : ""));
    } else {
      partes.push(token);
    }
  }
  salida = partes.join(" ").replace(/\s+([,.;:!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
  if (salida) salida = salida.charAt(0).toUpperCase() + salida.slice(1);
  return salida && salida !== original ? salida : original;
}

module.exports = {
  categoriaEs,
  traducirDescripcion,
  parsear,
  descubrir,
  instantanea,
  muestra,
  __pruebas: { fijarFetch },
};
