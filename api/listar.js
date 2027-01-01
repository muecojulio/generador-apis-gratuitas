"use strict";

/**
 * GET /api/listar
 * Devuelve las APIs publicadas en este taller. Lee el registro que va
 * empaquetado con la función, así que responde al instante y funciona
 * incluso sin ninguna variable de entorno configurada.
 *
 * La lista se cachea una hora en la instancia y un minuto en el navegador/CDN,
 * con ETag para que un `If-None-Match` se lleve un 304 sin cuerpo.
 */

const http = require("../lib/http");
const catalogo = require("../lib/catalogo");
const { limitesDe } = require("../lib/limites");
const detalle = require("../catalogo.json");

module.exports = function handler(req, res) {
  const metodo = String((req && req.method) || "GET").toUpperCase();
  if (metodo === "OPTIONS") {
    http.enviarJson(req, res, 204, {}, { publico: true });
    return;
  }
  if (metodo !== "GET" && metodo !== "HEAD") {
    http.enviarJson(req, res, 405, { error: "Usa GET." }, { publico: true, cabeceras: { Allow: "GET, HEAD, OPTIONS" } });
    return;
  }
  // Con ?nombre=<x> se devuelve el plano de UNA API (lo justo para abrirla en
  // el diseñador al editarla). Sin la huella del token: nunca sale del servidor.
  let nombrePedido = "";
  try {
    nombrePedido =
      new URL(String((req && req.url) || "/api/listar"), "http://taller.local").searchParams.get("nombre") || "";
  } catch {
    nombrePedido = "";
  }
  if (nombrePedido) {
    const spec = catalogo.buscar(nombrePedido);
    if (!spec) {
      http.enviarJson(req, res, 404, { error: "No existe una API con ese nombre." }, { publico: true });
      return;
    }
    const ficha = (detalle.apis || []).find((api) => api.nombre === spec.nombre) || {};
    http.enviarJson(
      req,
      res,
      200,
      {
        nombre: spec.nombre,
        titulo: spec.titulo,
        resumen: spec.resumen,
        descripcion: String(spec.descripcion || ""),
        soloLectura: Boolean(spec.soloLectura),
        limites: spec.limites || limitesDe(spec),
        protegida: Boolean(spec.auth && spec.auth.hash),
        modoToken: spec.auth && spec.auth.modo === "todo" ? "todo" : "escritura",
        recursos: (spec.recursos || []).map((recurso) => ({
          nombre: recurso.nombre,
          titulo: recurso.titulo,
          campos: recurso.campos || [],
        })),
        publicado: ficha.publicado || null,
        actualizado: ficha.actualizado || null,
      },
      { publico: true }
    );
    return;
  }

  try {
    const fichas = new Map((detalle.apis || []).map((api) => [api.nombre, api]));
    const apis = catalogo.publicadas().map((api) => ({
      ...api,
      ruta: "/api/" + api.nombre,
      publicado: (fichas.get(api.nombre) || {}).publicado || null,
      actualizado: (fichas.get(api.nombre) || {}).actualizado || null,
    }));
    http.enviarJson(
      req,
      res,
      200,
      {
        total: apis.length,
        apis,
        documentacion: "/docs",
        taller: "/api/salud",
        fuentes: "/api/fuentes",
        proveedores: "/api/proveedores",
        privacidad: "/privacidad",
      },
      { publico: true, cache: 60, etag: true }
    );
  } catch {
    http.enviarJson(
      req,
      res,
      500,
      { error: "No pude leer el catálogo.", apis: [] },
      { publico: true }
    );
  }
};
