"use strict";

/**
 * POST /api/eliminar { nombre, secreto }
 * Borra una API publicada: su carpeta api/<nombre>/spec.json y sus datos
 * data/<nombre>.json, y reescribe lib/registro.js y catalogo.json sin ella.
 *
 *  - Con GITHUB_PAT (Vercel): todo se hace por la API de GitHub, en este
 *    orden seguro: primero el registro sin la API, luego el catálogo, y al
 *    final se borran el spec y los datos. Cada escritura es un commit, así
 *    que Vercel redespliega solo y la dirección deja de responder.
 *  - Sin token (servidor local): las mismas operaciones en disco.
 *
 * Mismas defensas que /api/generar: origen confiable, clave del taller por
 * huella, cupo por IP y nombre validado contra el catálogo.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const gh = require("../lib/github");
const catalogo = require("../lib/catalogo");
const cache = require("../lib/cache");
const http = require("../lib/http");
const cupo = require("../lib/cupo");

const MAX_CUERPO = 4096;

/** Mismo formato que scripts/registrar.mjs: si no coincide, el próximo registro lo reescribe sin ruido. */
function contenidoRegistro(nombres) {
  const orden = nombres.slice().sort((a, b) => a.localeCompare(b));
  return [
    '"use strict";',
    "",
    "// ARCHIVO GENERADO. No lo edites a mano.",
    "// Lo reescribe scripts/registrar.mjs a partir de api/<nombre>/spec.json.",
    "// Las rutas son literales a propósito: así Vercel empaqueta cada plano",
    "// dentro de la función y la API responde sin leer nada más.",
    "",
    "const registro = {",
    ...orden.map(
      (nombre) => "  " + JSON.stringify(nombre) + ": require(" + JSON.stringify("../api/" + nombre + "/spec.json") + "),"
    ),
    "};",
    "",
    "module.exports = { registro, nombres: Object.keys(registro) };",
    "",
  ].join("\n");
}

function hash(texto) {
  return crypto.createHash("sha256").update(String(texto), "utf8").digest();
}

function secretoOk(dado) {
  const esperado = process.env.GENERADOR_SECRETO || "";
  if (!esperado) return true;
  return crypto.timingSafeEqual(hash(dado || ""), hash(esperado));
}

function rutaContenido(relativo) {
  return "/repos/" + gh.OWNER + "/" + gh.REPO + "/contents/" + relativo;
}

/** Lee un archivo del repositorio. Devuelve null si no existe (404). */
async function leerContenido(relativo) {
  const res = await gh.pedir("GET", rutaContenido(relativo) + "?ref=" + encodeURIComponent(gh.BRANCH));
  if (res.status === 404) return null;
  if (res.status !== 200 || !res.json || typeof res.json.content !== "string") {
    const error = new Error("GitHub no entregó " + relativo + " (estado " + res.status + ").");
    error.status = 502;
    throw error;
  }
  return {
    texto: Buffer.from(res.json.content, "base64").toString("utf8"),
    sha: res.json.sha || null,
  };
}

async function escribirContenido(relativo, texto, mensaje, sha) {
  const res = await gh.pedir("PUT", rutaContenido(relativo), {
    message: mensaje,
    content: Buffer.from(texto, "utf8").toString("base64"),
    branch: gh.BRANCH,
    ...(sha ? { sha } : {}),
  });
  if (res.status !== 200 && res.status !== 201) {
    const error = new Error((res.json && res.json.message) || "GitHub no aceptó el cambio en " + relativo + ".");
    error.status = 502;
    throw error;
  }
  return res.json;
}

async function borrarContenido(relativo, mensaje) {
  const actual = await leerContenido(relativo);
  if (!actual) return false;
  const res = await gh.pedir("DELETE", rutaContenido(relativo), {
    message: mensaje,
    sha: actual.sha,
    branch: gh.BRANCH,
  });
  if (res.status !== 200) {
    const error = new Error((res.json && res.json.message) || "GitHub no pudo borrar " + relativo + ".");
    error.status = 502;
    throw error;
  }
  return true;
}

/** Nombres que quedan en el registro: los del registro actual del repositorio, menos el que se borra. */
async function nombresRestantes(nombre) {
  const actual = await leerContenido("lib/registro.js");
  if (!actual) return [];
  const nombres = [];
  for (const coincidencia of actual.texto.matchAll(/"([^"]+)":\s*require\(/g)) {
    if (coincidencia[1] !== nombre && !nombres.includes(coincidencia[1])) nombres.push(coincidencia[1]);
  }
  return nombres;
}

async function eliminarEnGitHub(nombre) {
  // 1) El registro sin la API (si el spec se borrara antes, un despliegue
  //    intermedio rompería la función al exigir un archivo que ya no está).
  const registroActual = await leerContenido("lib/registro.js");
  const restantes = await nombresRestantes(nombre);
  await escribirContenido(
    "lib/registro.js",
    contenidoRegistro(restantes),
    "api: eliminar " + nombre + " (registro)",
    registroActual ? registroActual.sha : null
  );

  // 2) El catálogo sin su ficha.
  const catalogoActual = await leerContenido("catalogo.json");
  let catalogoJson = { apis: [] };
  if (catalogoActual) {
    try {
      catalogoJson = JSON.parse(catalogoActual.texto);
    } catch {
      const error = new Error("catalogo.json no es JSON válido en el repositorio; no lo toco. Bórralo a mano y reintenta.");
      error.status = 502;
      throw error;
    }
  }
  const apisRestantes = (catalogoJson.apis || []).filter((api) => api && api.nombre !== nombre);
  await escribirContenido(
    "catalogo.json",
    JSON.stringify({ apis: apisRestantes }, null, 2) + "\n",
    "api: eliminar " + nombre + " (catálogo)",
    catalogoActual ? catalogoActual.sha : null
  );

  // 3) El plano y 4) los datos guardados.
  await borrarContenido("api/" + nombre + "/spec.json", "api: eliminar " + nombre);
  const datosBorrados = await borrarContenido("data/" + nombre + ".json", "datos: eliminar " + nombre);
  return datosBorrados;
}

function eliminarEnDisco(nombre) {
  const raiz = path.resolve(__dirname, "..");
  const carpetaApi = path.resolve(raiz, "api");
  const carpeta = path.join(carpetaApi, nombre);
  if (!carpeta.startsWith(carpetaApi + path.sep)) {
    const error = new Error("Ruta rechazada.");
    error.status = 400;
    throw error;
  }

  const restantes = fs
    .readdirSync(carpetaApi, { withFileTypes: true })
    .filter((entrada) => entrada.isDirectory() && entrada.name !== nombre)
    .map((entrada) => entrada.name)
    .filter((dir) => fs.existsSync(path.join(carpetaApi, dir, "spec.json")))
    .sort((a, b) => a.localeCompare(b));

  fs.writeFileSync(path.join(raiz, "lib", "registro.js"), contenidoRegistro(restantes));

  const archivoCatalogo = path.join(raiz, "catalogo.json");
  let catalogoJson = { apis: [] };
  if (fs.existsSync(archivoCatalogo)) catalogoJson = JSON.parse(fs.readFileSync(archivoCatalogo, "utf8"));
  const apisRestantes = (catalogoJson.apis || []).filter((api) => api && api.nombre !== nombre);
  fs.writeFileSync(archivoCatalogo, JSON.stringify({ apis: apisRestantes }, null, 2) + "\n");

  fs.rmSync(carpeta, { recursive: true, force: true });

  const archivoDatos = path.join(raiz, "data", nombre + ".json");
  const datosBorrados = fs.existsSync(archivoDatos);
  if (datosBorrados) fs.rmSync(archivoDatos, { force: true });
  return datosBorrados;
}

/** Fuera también de la memoria de esta instancia, para que deje de responder sin esperar al redespliegue. */
function olvidarDeLaMemoria(nombre) {
  if (Object.prototype.hasOwnProperty.call(catalogo.registro, nombre)) delete catalogo.registro[nombre];
  cache.borrarPrefijo("catalogo:");
  cache.borrar("spec-disco:" + nombre);
  cache.borrarPrefijo("datos:" + nombre);
}

module.exports = async function handler(req, res) {
  try {
    const metodo = String((req && req.method) || "GET").toUpperCase();
    if (metodo === "OPTIONS") {
      http.enviarJson(req, res, 204, {}, { publico: false, cabeceras: { "X-Robots-Tag": "noindex" } });
      return;
    }
    if (metodo !== "POST") {
      http.enviarJson(
        req,
        res,
        405,
        { error: "Usa POST para eliminar una API." },
        { publico: false, cabeceras: { Allow: "POST, OPTIONS", "X-Robots-Tag": "noindex" } }
      );
      return;
    }
    if (!http.solicitudConfiable(req)) {
      http.enviarJson(
        req,
        res,
        403,
        { error: "Este formulario solo acepta peticiones del propio sitio." },
        { publico: false, cabeceras: { "X-Robots-Tag": "noindex" } }
      );
      return;
    }

    let entrada;
    try {
      entrada = await http.leerJson(req, MAX_CUERPO);
    } catch (error) {
      http.enviarJson(req, res, error.status || 400, { error: error.message || "No pude leer el pedido." }, { publico: false });
      return;
    }
    if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
      http.enviarJson(req, res, 400, { error: "El pedido debe ser un objeto JSON." }, { publico: false });
      return;
    }
    if (!secretoOk(entrada.secreto)) {
      http.enviarJson(req, res, 401, { error: "La clave del taller no coincide." }, { publico: false });
      return;
    }

    const nombre = String(entrada.nombre || "").trim().toLowerCase();
    if (!catalogo.valido(nombre)) {
      http.enviarJson(req, res, 400, { error: "Elige un nombre válido de API (minúsculas, números y guiones, 2 a 48)." }, { publico: false });
      return;
    }
    if (!catalogo.buscar(nombre)) {
      http.enviarJson(req, res, 404, { error: "No existe una API con ese nombre." }, { publico: false });
      return;
    }

    const permiso = cupo.consumir(req, "eliminar", Number(process.env.TALLER_CUPO_ELIMINAR_HORA) || 12, 60 * 60 * 1000);
    if (!permiso.ok) {
      http.enviarJson(
        req,
        res,
        429,
        {
          error: "Llegamos al cupo de esta hora para cuidar el plan gratuito. Prueba más tarde.",
          reinicio: permiso.reinicio,
        },
        { publico: false, cabeceras: { "Retry-After": String(permiso.segundos) } }
      );
      return;
    }

    let datosBorrados = false;
    if (gh.token()) {
      datosBorrados = await eliminarEnGitHub(nombre);
    } else {
      try {
        datosBorrados = eliminarEnDisco(nombre);
      } catch (error) {
        if (error && error.status === 400) throw error;
        const fallo = new Error(
          "No pude borrar la API en este servidor. En Vercel hace falta la clave GITHUB_PAT; en local, permiso de escritura en la carpeta."
        );
        fallo.status = 500;
        throw fallo;
      }
    }

    olvidarDeLaMemoria(nombre);

    http.enviarJson(
      req,
      res,
      200,
      {
        ok: true,
        nombre,
        datosBorrados,
        mensaje: "API eliminada. En uno o dos minutos dejará de responder y de aparecer en la lista.",
      },
      { publico: false, cabeceras: { "X-Robots-Tag": "noindex" } }
    );
  } catch (error) {
    http.enviarJson(
      req,
      res,
      error.status || 500,
      { error: error.status && error.status < 500 ? error.message : "No pude eliminar la API. Inténtalo otra vez." },
      { publico: false }
    );
  }
};
