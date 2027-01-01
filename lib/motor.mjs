// @ts-nocheck
/**
 * El lector: convierte una descripción en un plano (tablas, campos y reglas).
 *
 * Es determinista y no ejecuta nada de nadie: solo texto -> datos. Lo usan el
 * navegador (para la vista previa) y GitHub Actions (cuando no hay ningún modelo
 * de IA disponible). Nunca escribe código.
 *
 * Además de descripciones detalladas («Tabla productos con campos: …»), el
 * lector entiende **ideas breves** («una API para mi taquería: platillos y
 * pedidos») y las completa en automático: propone las tablas típicas del tema
 * (DOMINIOS) o las entidades mencionadas, con sus campos habituales. El texto
 * detallado siempre manda: la inferencia solo rellena lo que falta.
 */

const TIPOS = ["texto", "numero", "entero", "booleano", "email", "fecha"];
const RESERVADOS_CAMPO = new Set([
  "id",
  "creado",
  "actualizado",
  "__proto__",
  "prototype",
  "constructor",
  "tostring",
  "valueof",
  "hasownproperty",
]);
export const RESERVADOS_API = new Set([
  "api",
  "assets",
  "constructor",
  "data",
  "docs",
  "eliminar",
  "estado",
  "fuentes",
  "generar",
  "hasownproperty",
  "index",
  "lib",
  "listar",
  "privacidad",
  "prototype",
  "proveedores",
  "public",
  "salud",
  "scripts",
  "seguridad",
  "spec",
  "specs",
  "static",
  "tostring",
  "valueof",
]);

/**
 * Convierte reglas compactas [nombre, tipo, requerido, extra?] en campos.
 * @param {Array<[string,string,number,object?]>} reglas
 */
function listaDeCampos(reglas) {
  return reglas.map(([nombre, tipo, requerido, extra]) => ({
    nombre,
    tipo,
    requerido: Boolean(requerido),
    ...(extra || {}),
  }));
}

/**
 * Campos típicos por nombre de recurso. Se usan para completar en automático
 * cualquier tabla (venga de una idea breve o de una descripción detallada):
 * solo se agregan los que falten, nunca se pisan los que la persona escribió.
 */
const CAMPOS_TIPICOS = [
  {
    claves: ["producto", "articulo", "mercancia"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["descripcion", "texto", 0, { max: 500 }],
      ["precio", "numero", 1, { min: 0 }],
      ["existencias", "entero", 0, { min: 0 }],
      ["activo", "booleano", 0],
    ]),
  },
  {
    claves: ["medicamento"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["descripcion", "texto", 0, { max: 500 }],
      ["precio", "numero", 1, { min: 0 }],
      ["existencias", "entero", 0, { min: 0 }],
      ["requiere-receta", "booleano", 0],
    ]),
  },
  {
    claves: ["categoria"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 80 }],
      ["descripcion", "texto", 0, { max: 300 }],
    ]),
  },
  {
    claves: ["cliente", "socio", "usuario", "contacto", "huesped", "estudiante", "alumno", "paciente", "proveedor", "miembro", "comprador"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["correo", "email", 1, { max: 160 }],
      ["telefono", "texto", 0, { max: 40 }],
      ["activo", "booleano", 0],
    ]),
  },
  {
    claves: ["pedido", "orden", "comanda", "compra"],
    campos: listaDeCampos([
      ["cliente", "texto", 0, { max: 120 }],
      ["detalle", "texto", 0, { max: 500 }],
      ["total", "numero", 0, { min: 0 }],
      ["estado", "texto", 0, { max: 60 }],
      ["fecha", "fecha", 0],
    ]),
  },
  {
    claves: ["venta", "factura"],
    campos: listaDeCampos([
      ["cliente", "texto", 0, { max: 120 }],
      ["concepto", "texto", 1, { max: 200 }],
      ["monto", "numero", 1, { min: 0 }],
      ["fecha", "fecha", 0],
    ]),
  },
  {
    claves: ["nota", "tarea", "recordatorio"],
    campos: listaDeCampos([
      ["titulo", "texto", 1, { max: 120 }],
      ["cuerpo", "texto", 0, { max: 2000 }],
      ["hecha", "booleano", 0],
    ]),
  },
  {
    claves: ["libro"],
    campos: listaDeCampos([
      ["titulo", "texto", 1, { max: 120 }],
      ["autor", "texto", 0, { max: 120 }],
      ["anio", "entero", 0],
      ["disponible", "booleano", 0],
    ]),
  },
  {
    claves: ["prestamo"],
    campos: listaDeCampos([
      ["libro", "texto", 1, { max: 120 }],
      ["lector", "texto", 0, { max: 120 }],
      ["fecha-entrega", "fecha", 0],
    ]),
  },
  {
    claves: ["cita", "turno", "reservacion", "reserva"],
    campos: listaDeCampos([
      ["cliente", "texto", 1, { max: 120 }],
      ["servicio", "texto", 0, { max: 200 }],
      ["fecha", "fecha", 1],
      ["estado", "texto", 0, { max: 60 }],
    ]),
  },
  {
    claves: ["evento"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["fecha", "fecha", 1],
      ["lugar", "texto", 0, { max: 200 }],
      ["capacidad", "entero", 0, { min: 0 }],
    ]),
  },
  {
    claves: ["mascota"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 80 }],
      ["especie", "texto", 0, { max: 80 }],
      ["raza", "texto", 0, { max: 80 }],
      ["edad", "entero", 0, { min: 0 }],
    ]),
  },
  {
    claves: ["vehiculo"],
    campos: listaDeCampos([
      ["marca", "texto", 0, { max: 80 }],
      ["modelo", "texto", 0, { max: 80 }],
      ["placa", "texto", 1, { max: 30 }],
      ["propietario", "texto", 0, { max: 120 }],
    ]),
  },
  {
    claves: ["propiedad", "inmueble", "departamento", "casa"],
    campos: listaDeCampos([
      ["titulo", "texto", 1, { max: 120 }],
      ["precio", "numero", 1, { min: 0 }],
      ["direccion", "texto", 0, { max: 300 }],
      ["disponible", "booleano", 0],
    ]),
  },
  {
    claves: ["curso", "clase"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["nivel", "texto", 0, { max: 60 }],
      ["descripcion", "texto", 0, { max: 500 }],
    ]),
  },
  {
    claves: ["servicio"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["descripcion", "texto", 0, { max: 500 }],
      ["precio", "numero", 0, { min: 0 }],
    ]),
  },
  {
    claves: ["gasto", "egreso", "pago"],
    campos: listaDeCampos([
      ["concepto", "texto", 1, { max: 200 }],
      ["monto", "numero", 1, { min: 0 }],
      ["categoria", "texto", 0, { max: 80 }],
      ["fecha", "fecha", 0],
    ]),
  },
  {
    claves: ["ingreso"],
    campos: listaDeCampos([
      ["concepto", "texto", 1, { max: 200 }],
      ["monto", "numero", 1, { min: 0 }],
      ["fecha", "fecha", 0],
    ]),
  },
  {
    claves: ["mensaje", "comentario"],
    campos: listaDeCampos([
      ["autor", "texto", 0, { max: 120 }],
      ["texto", "texto", 1, { max: 2000 }],
      ["fecha", "fecha", 0],
    ]),
  },
  {
    claves: ["inventario"],
    campos: listaDeCampos([
      ["producto", "texto", 1, { max: 120 }],
      ["cantidad", "entero", 1, { min: 0 }],
      ["ubicacion", "texto", 0, { max: 120 }],
    ]),
  },
  {
    claves: ["platillo", "comida"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["descripcion", "texto", 0, { max: 300 }],
      ["precio", "numero", 1, { min: 0 }],
    ]),
  },
  {
    claves: ["receta"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["ingredientes", "texto", 0, { max: 1000 }],
      ["porciones", "entero", 0, { min: 1 }],
      ["tiempo-minutos", "entero", 0, { min: 0 }],
    ]),
  },
  {
    claves: ["rutina", "entrenamiento"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["descripcion", "texto", 0, { max: 500 }],
      ["duracion-minutos", "entero", 0, { min: 0 }],
    ]),
  },
  {
    claves: ["jugador"],
    campos: listaDeCampos([
      ["alias", "texto", 1, { max: 60 }],
      ["pais", "texto", 0, { max: 80 }],
      ["puntos", "entero", 0, { min: 0 }],
    ]),
  },
  {
    claves: ["partida"],
    campos: listaDeCampos([
      ["juego", "texto", 1, { max: 120 }],
      ["jugador", "texto", 0, { max: 80 }],
      ["puntos", "entero", 0, { min: 0 }],
      ["fecha", "fecha", 0],
    ]),
  },
  {
    claves: ["destino"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["pais", "texto", 0, { max: 80 }],
      ["ciudad", "texto", 0, { max: 80 }],
      ["moneda", "texto", 0, { max: 12 }],
      ["presupuesto-diario", "numero", 0, { min: 0 }],
      ["visitado", "booleano", 0],
    ]),
  },
  {
    claves: ["bitacora"],
    campos: listaDeCampos([
      ["destino", "texto", 0, { max: 120 }],
      ["fecha", "fecha", 0],
      ["notas", "texto", 0, { max: 400 }],
    ]),
  },
  {
    claves: ["atleta"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["correo", "email", 1, { max: 160 }],
      ["ciudad", "texto", 0, { max: 80 }],
      ["activo", "booleano", 0],
    ]),
  },
  {
    claves: ["asistente", "invitado"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["correo", "email", 0, { max: 160 }],
      ["evento", "texto", 0, { max: 120 }],
    ]),
  },
  {
    claves: ["empleado", "trabajador"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["puesto", "texto", 0, { max: 80 }],
      ["salario", "numero", 0, { min: 0 }],
      ["correo", "email", 0, { max: 160 }],
    ]),
  },
  {
    claves: ["cuenta"],
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["saldo", "numero", 0, { min: 0 }],
    ]),
  },
].map((entrada) => ({ ...entrada, patron: new RegExp("^(" + entrada.claves.join("|") + ")s?$") }));

const RECURSOS_COMIDA = [
  {
    nombre: "platillos",
    campos: listaDeCampos([
      ["nombre", "texto", 1, { max: 120 }],
      ["descripcion", "texto", 0, { max: 300 }],
      ["precio", "numero", 1, { min: 0 }],
      ["categoria", "texto", 0, { max: 80 }],
    ]),
  },
  {
    nombre: "pedidos",
    campos: listaDeCampos([
      ["platillo", "texto", 1, { max: 120 }],
      ["cantidad", "entero", 1, { min: 1 }],
      ["total", "numero", 0, { min: 0 }],
      ["estado", "texto", 0, { max: 60 }],
      ["fecha", "fecha", 0],
    ]),
  },
];

/**
 * Negocios/temas conocidos: si la idea breve menciona uno, el motor propone
 * sus tablas típicas sin que la persona tenga que enumerarlas.
 */
const DOMINIOS = [
  { patron: /\b(taquer[ií]a|restaurante|loncher[ií]a|pizzer[ií]a)\b/i, nombre: "taqueria", recursos: RECURSOS_COMIDA },
  { patron: /\b(cafeter[ií]a|panader[ií]a)\b/i, nombre: "cafeteria", recursos: RECURSOS_COMIDA },
  {
    patron: /\bfarmacia\b/i,
    nombre: "farmacia",
    recursos: [
      {
        nombre: "medicamentos",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["descripcion", "texto", 0, { max: 300 }],
          ["precio", "numero", 1, { min: 0 }],
          ["existencias", "entero", 0, { min: 0 }],
          ["requiere-receta", "booleano", 0],
        ]),
      },
      {
        nombre: "recetas",
        campos: listaDeCampos([
          ["medicamento", "texto", 1, { max: 120 }],
          ["paciente", "texto", 0, { max: 120 }],
          ["fecha", "fecha", 0],
        ]),
      },
    ],
  },
  {
    patron: /\b(tienda|comercio|ferreter[ií]a|papeler[ií]a|abarrotes|supermercado|miscel[aá]nea)\b/i,
    nombre: "tienda",
    recursos: [
      {
        nombre: "productos",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["descripcion", "texto", 0, { max: 500 }],
          ["precio", "numero", 1, { min: 0 }],
          ["existencias", "entero", 0, { min: 0 }],
          ["activo", "booleano", 0],
        ]),
      },
      {
        nombre: "categorias",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 80 }],
          ["descripcion", "texto", 0, { max: 300 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(viajes?|destinos?|vacaciones|turismo)\b/i,
    nombre: "viajes",
    recursos: [
      {
        nombre: "destinos",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["pais", "texto", 0, { max: 80 }],
          ["ciudad", "texto", 0, { max: 80 }],
          ["moneda", "texto", 0, { max: 12 }],
          ["presupuesto-diario", "numero", 0, { min: 1 }],
          ["visitado", "booleano", 0],
        ]),
      },
      {
        nombre: "bitacoras",
        campos: listaDeCampos([
          ["destino", "texto", 1, { max: 120 }],
          ["fecha", "fecha", 0],
          ["notas", "texto", 0, { max: 400 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(gimnasio|club|deportivo|fitness|entrenamiento)\b/i,
    nombre: "gimnasio",
    recursos: [
      {
        nombre: "socios",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["correo", "email", 1, { max: 160 }],
          ["telefono", "texto", 0, { max: 40 }],
          ["activo", "booleano", 0],
        ]),
      },
      {
        nombre: "rutinas",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["descripcion", "texto", 0, { max: 500 }],
          ["duracion-minutos", "entero", 0, { min: 0 }],
          ["intensidad", "texto", 0, { max: 60 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(biblioteca|librer[ií]a)\b/i,
    nombre: "biblioteca",
    recursos: [
      {
        nombre: "libros",
        campos: listaDeCampos([
          ["titulo", "texto", 1, { max: 120 }],
          ["autor", "texto", 0, { max: 120 }],
          ["anio", "entero", 0],
          ["disponible", "booleano", 0],
        ]),
      },
      {
        nombre: "prestamos",
        campos: listaDeCampos([
          ["libro", "texto", 1, { max: 120 }],
          ["lector", "texto", 0, { max: 120 }],
          ["fecha-entrega", "fecha", 0],
        ]),
      },
    ],
  },
  {
    patron: /\b(veterinaria|mascotas)\b/i,
    nombre: "veterinaria",
    recursos: [
      {
        nombre: "mascotas",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 80 }],
          ["especie", "texto", 0, { max: 80 }],
          ["raza", "texto", 0, { max: 80 }],
          ["edad", "entero", 0, { min: 0 }],
        ]),
      },
      {
        nombre: "citas",
        campos: listaDeCampos([
          ["mascota", "texto", 1, { max: 80 }],
          ["motivo", "texto", 0, { max: 300 }],
          ["fecha", "fecha", 1],
          ["estado", "texto", 0, { max: 60 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(hotel|hospedaje|alojamiento|motel)\b/i,
    nombre: "hotel",
    recursos: [
      {
        nombre: "reservaciones",
        campos: listaDeCampos([
          ["huesped", "texto", 1, { max: 120 }],
          ["fecha-entrada", "fecha", 1],
          ["fecha-salida", "fecha", 0],
          ["estado", "texto", 0, { max: 60 }],
        ]),
      },
      {
        nombre: "huespedes",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["correo", "email", 0, { max: 160 }],
          ["telefono", "texto", 0, { max: 40 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(escuela|colegio|academia|cursos?)\b/i,
    nombre: "escuela",
    recursos: [
      {
        nombre: "estudiantes",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["correo", "email", 1, { max: 160 }],
          ["curso", "texto", 0, { max: 120 }],
        ]),
      },
      {
        nombre: "cursos",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["nivel", "texto", 0, { max: 60 }],
          ["descripcion", "texto", 0, { max: 500 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(taller|mec[áa]nic)/i,
    nombre: "taller-mecanico",
    recursos: [
      {
        nombre: "vehiculos",
        campos: listaDeCampos([
          ["placa", "texto", 1, { max: 30 }],
          ["marca", "texto", 0, { max: 80 }],
          ["modelo", "texto", 0, { max: 80 }],
          ["propietario", "texto", 0, { max: 120 }],
        ]),
      },
      {
        nombre: "servicios",
        campos: listaDeCampos([
          ["vehiculo", "texto", 0, { max: 30 }],
          ["descripcion", "texto", 0, { max: 500 }],
          ["precio", "numero", 0, { min: 0 }],
          ["estado", "texto", 0, { max: 60 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(inmobiliaria|bienes\s+ra[ií]ces|inmuebles?)\b/i,
    nombre: "inmobiliaria",
    recursos: [
      {
        nombre: "propiedades",
        campos: listaDeCampos([
          ["titulo", "texto", 1, { max: 120 }],
          ["precio", "numero", 1, { min: 0 }],
          ["direccion", "texto", 0, { max: 300 }],
          ["disponible", "booleano", 0],
        ]),
      },
      {
        nombre: "clientes",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["correo", "email", 0, { max: 160 }],
          ["telefono", "texto", 0, { max: 40 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(sal[oó]n|belleza|barber[ií]a|spa)\b/i,
    nombre: "salon-belleza",
    recursos: [
      {
        nombre: "clientes",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["correo", "email", 0, { max: 160 }],
          ["telefono", "texto", 0, { max: 40 }],
        ]),
      },
      {
        nombre: "citas",
        campos: listaDeCampos([
          ["cliente", "texto", 1, { max: 120 }],
          ["servicio", "texto", 0, { max: 120 }],
          ["fecha", "fecha", 1],
          ["estado", "texto", 0, { max: 60 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(lavander[ií]a)\b/i,
    nombre: "lavanderia",
    recursos: [
      {
        nombre: "servicios",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["descripcion", "texto", 0, { max: 300 }],
          ["precio", "numero", 0, { min: 0 }],
        ]),
      },
      {
        nombre: "pedidos",
        campos: listaDeCampos([
          ["cliente", "texto", 0, { max: 120 }],
          ["estado", "texto", 0, { max: 60 }],
          ["fecha", "fecha", 0],
        ]),
      },
    ],
  },
  {
    patron: /\b(estacionamiento|parking)\b/i,
    nombre: "estacionamiento",
    recursos: [
      {
        nombre: "vehiculos",
        campos: listaDeCampos([
          ["placa", "texto", 1, { max: 30 }],
          ["entrada", "fecha", 0],
          ["salida", "fecha", 0],
          ["tarifa", "numero", 0, { min: 0 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(eventos?|conciertos?|bodas?)\b/i,
    nombre: "eventos",
    recursos: [
      {
        nombre: "eventos",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["fecha", "fecha", 1],
          ["lugar", "texto", 0, { max: 200 }],
          ["capacidad", "entero", 0, { min: 0 }],
        ]),
      },
      {
        nombre: "asistentes",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["correo", "email", 0, { max: 160 }],
          ["evento", "texto", 0, { max: 120 }],
        ]),
      },
    ],
  },
  {
    patron: /\b(arcade|videojuegos?|video\s*juegos?|gaming|esports?)\b/i,
    nombre: "arcade",
    recursos: [
      {
        nombre: "jugadores",
        campos: listaDeCampos([
          ["alias", "texto", 1, { max: 60 }],
          ["pais", "texto", 0, { max: 80 }],
          ["puntos", "entero", 0, { min: 0 }],
        ]),
      },
      {
        nombre: "partidas",
        campos: listaDeCampos([
          ["juego", "texto", 1, { max: 120 }],
          ["jugador", "texto", 0, { max: 80 }],
          ["puntos", "entero", 0, { min: 0 }],
          ["fecha", "fecha", 0],
        ]),
      },
    ],
  },
  {
    patron: /\b(finanzas|gastos|contabilidad|presupuestos?)\b/i,
    nombre: "finanzas",
    recursos: [
      {
        nombre: "gastos",
        campos: listaDeCampos([
          ["concepto", "texto", 1, { max: 200 }],
          ["monto", "numero", 1, { min: 0 }],
          ["categoria", "texto", 0, { max: 80 }],
          ["fecha", "fecha", 0],
        ]),
      },
      {
        nombre: "cuentas",
        campos: listaDeCampos([
          ["nombre", "texto", 1, { max: 120 }],
          ["saldo", "numero", 0, { min: 0 }],
        ]),
      },
    ],
  },
];

const PALABRAS_NO_ENTIDAD = new Set([
  "quiero", "necesito", "quisiera", "deseo", "puedo", "podria", "debe", "deben",
  "listar", "crear", "actualizar", "borrar", "eliminar", "consultar", "ver",
  "obtener", "agregar", "anadir", "editar", "modificar", "guardar", "buscar",
  "filtrar", "ordenar", "paginar", "mostrar", "llevar", "llevo", "gestionar",
  "administrar", "controlar", "registrar", "incluir", "incluye", "hacer",
  "armar", "buscar", "api", "tabla", "tablas", "recurso", "entidad", "datos",
  "dato", "informacion", "campos", "campo", "reglas", "regla", "acciones",
  "accion", "una", "uno", "cada", "todo", "toda", "ejemplo", "ejemplos",
  "manera", "forma", "veces", "paso", "pasos", "tambien", "ademas", "solo",
  "sola", "gratis", "nube", "automatico", "automatica",
]);

const CONTENEDORES = new Set([
  "inventario", "registro", "registros", "lista", "listado", "control",
  "catalogo", "sistema", "base", "datos",
]);

const CAMPOS_CONOCIDOS = new Set([
  "nombre", "titulo", "apellido", "correo", "email", "ciudad", "pais",
  "fecha", "telefono", "direccion", "descripcion", "contenido", "cuerpo",
  "detalle", "estado", "activo", "activa", "hecha", "hecho", "total",
  "monto", "cantidad", "existencias", "stock", "precio", "costo", "categoria",
  "mensaje", "texto", "autor", "alias", "puntos", "puntaje", "marca",
  "modelo", "placa", "propietario", "nivel", "lugar", "capacidad", "edad",
  "especie", "raza", "anio", "saldo", "concepto", "ingredientes", "porciones",
  "moneda", "visitado", "disponible", "intensidad", "duracion", "picante",
  "vegetariano", "mesa", "entregada", "entregado", "publicado", "visible",
  "completada", "completado", "pagado", "pagada", "invicto", "alta", "lector",
]);

const NOMBRES_ENTIDAD = new Set();
for (const dominio of DOMINIOS) {
  for (const recurso of dominio.recursos) {
    NOMBRES_ENTIDAD.add(recurso.nombre);
    for (const campo of recurso.campos) CAMPOS_CONOCIDOS.add(campo.nombre);
  }
}
for (const entrada of CAMPOS_TIPICOS) {
  for (const clave of entrada.claves) {
    NOMBRES_ENTIDAD.add(clave);
    NOMBRES_ENTIDAD.add(clave + "s");
    NOMBRES_ENTIDAD.add(clave + "es");
  }
  for (const campo of entrada.campos) CAMPOS_CONOCIDOS.add(campo.nombre);
}

function clonarCampos(campos) {
  return campos.map((campo) => ({ ...campo }));
}

function camposTipicosDe(nombreRecurso) {
  const entrada = CAMPOS_TIPICOS.find((item) => item.patron.test(String(nombreRecurso || "")));
  return entrada ? clonarCampos(entrada.campos) : [];
}

const SINONIMOS_CAMPO = { cuerpo: "contenido", contenido: "cuerpo", correo: "email", email: "correo" };

/**
 * Completa una tabla con sus campos típicos que falten (sin pisar ninguno
 * de los que la persona escribió, y sin duplicar sinónimos cuerpo/contenido).
 * @param {{campos:object[]}} recurso
 */
function enriquecerConTipicos(recurso) {
  const tipicos = camposTipicosDe(recurso.nombre);
  if (!tipicos.length) return;
  // Si la tabla ya trae campos de otro tema (las «recetas» de una farmacia no
  // son las de cocina), se respeta tal cual: nada de mezclar esquemas.
  const conocidos = new Set(tipicos.map((tipico) => tipico.nombre));
  for (const [nombre, sinonimo] of Object.entries(SINONIMOS_CAMPO)) {
    if (conocidos.has(sinonimo)) conocidos.add(nombre);
  }
  if (recurso.campos.some((campo) => !conocidos.has(campo.nombre))) return;
  for (const campo of tipicos) {
    if (recurso.campos.length >= 12) break;
    if (recurso.campos.some((existente) => existente.nombre === campo.nombre)) continue;
    const sinonimo = SINONIMOS_CAMPO[campo.nombre];
    if (sinonimo && recurso.campos.some((existente) => existente.nombre === sinonimo)) continue;
    recurso.campos.push(campo);
  }
}

/**
 * ¿Este nombre suelto parece una tabla (productos, clientes…) y no un campo
 * (nombre, precio…)? Sirve para no convertir entidades en campos de una
 * tabla fantasma cuando la idea viene en lenguaje natural.
 * @param {string} nombre
 */
function esNombreDeEntidad(nombre) {
  const limpio = slug(nombre);
  if (!limpio) return false;
  if (NOMBRES_ENTIDAD.has(limpio)) return true;
  return /s$/.test(limpio) && !CAMPOS_CONOCIDOS.has(limpio) && !limpio.includes("-");
}

/**
 * Adjunta campos mencionados en la idea («con nombre y precio») a la tabla
 * inferida a la que pertenecen por sus campos típicos; si ninguna encaja,
 * van a la primera.
 * @param {Array<{nombre:string,campos:object[]}>} recursos
 * @param {object[]} campos
 */
function adjuntarDondeCorresponda(recursos, campos) {
  for (const campo of campos) {
    const destino =
      recursos.find((recurso) =>
        camposTipicosDe(recurso.nombre).some((tipico) => tipico.nombre === campo.nombre)
      ) || recursos[0];
    if (!destino || destino.campos.length >= 12) continue;
    const tipico = camposTipicosDe(destino.nombre).find((item) => item.nombre === campo.nombre);
    // «fechas de entrada» suena a campo con guiones pero no es ninguno típico: se ignora.
    if (!tipico && campo.nombre.includes("-")) continue;
    if (destino.campos.some((existente) => existente.nombre === campo.nombre)) continue;
    if (tipico) {
      if (tipico.requerido) campo.requerido = true;
      if (campo.tipo === "texto" && tipico.tipo !== "texto") campo.tipo = tipico.tipo;
    }
    destino.campos.push(campo);
  }
}

/**
 * Si la idea menciona un negocio/tema conocido, devuelve sus tablas típicas
 * (copia independiente: la inferencia puede mutar los campos).
 * @param {string} texto
 */
function dominioDe(texto) {
  const dominio = DOMINIOS.find((item) => item.patron.test(String(texto || "")));
  if (!dominio) return null;
  return {
    nombre: dominio.nombre,
    recursos: dominio.recursos.map((recurso) => ({
      nombre: recurso.nombre,
      titulo: capitalizar(recurso.nombre),
      campos: clonarCampos(recurso.campos),
    })),
  };
}

/**
 * Entidades mencionadas en lenguaje natural en una idea breve:
 * «llevar inventario de productos», «gestionar clientes»,
 * «con socios y sus rutinas». Devuelve hasta 3 nombres de tabla en orden.
 * @param {string} texto
 * @returns {string[]}
 */
function entidadesNaturales(texto) {
  const plano = String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const encontradas = [];
  const agregar = (cruda) => {
    let palabra = slug(cruda || "");
    if (!palabra || palabra.length < 3) return;
    if (PALABRAS_NO_ENTIDAD.has(palabra)) return;
    // «notas» es a la vez campo típico de una bitácora y una entidad: manda la entidad.
    if (CAMPOS_CONOCIDOS.has(palabra) && !NOMBRES_ENTIDAD.has(palabra)) return;
    if (!NOMBRES_ENTIDAD.has(palabra)) {
      for (const entrada of CAMPOS_TIPICOS) {
        if (entrada.claves.includes(palabra)) {
          palabra = /[aeiou]$/.test(palabra) ? palabra + "s" : palabra + "es";
          break;
        }
      }
    }
    if (!encontradas.includes(palabra) && encontradas.length < 8) encontradas.push(palabra);
  };
  const articulo = "(?:los\\s+|las\\s+|el\\s+|la\\s+|un\\s+|una\\s+|sus\\s+|tus\\s+|mis\\s+)?";
  // «inventario de productos»: manda el sustantivo del final.
  for (const m of plano.matchAll(
    new RegExp("\\b(?:inventario|registro|lista|listado|control|catalogo|sistema)\\s+de\\s+" + articulo + "([a-z][a-z0-9-]{2,24})", "g")
  )) {
    agregar(m[1]);
  }
  // «Una API de recetas…»: la primera palabra tras «api de/para».
  for (const m of plano.matchAll(
    new RegExp("\\bapi\\s+(?:de|del|para|sobre)\\s+(?:una?\\s+|el\\s+|la\\s+|mi\\s+|tu\\s+)?(?:gestionar\\s+|llevar\\s+|guardar\\s+)?([a-z][a-z0-9-]{2,24})", "g")
  )) {
    agregar(m[1]);
  }
  for (const m of plano.matchAll(
    new RegExp("\\b(?:llevar|llevo|gestionar|administrar|controlar|registrar|guardar|incluir|incluye)\\s+" + articulo + "([a-z][a-z0-9-]{2,24})", "g")
  )) {
    agregar(m[1]);
  }
  for (const m of plano.matchAll(
    new RegExp("\\b(?:con|y|e)\\s+" + articulo + "([a-z][a-z0-9-]{2,24})", "g")
  )) {
    agregar(m[1]);
  }
  const concretas = encontradas.filter((palabra) => !CONTENEDORES.has(palabra));
  return (concretas.length ? concretas : encontradas).slice(0, 3);
}

/** Palabras que nunca son el nombre de un campo. */
const PALABRAS_VACIAS =
  /^(?:quiero|necesito|puedo|podr[ií]a|debe|deben|deber[ií]a|listar|crear|actualizar|borrar|eliminar|consultar|ver|obtener|agregar|a[ñn]adir|editar|modificar|guardar|buscar|filtrar|ordenar|paginar|subir|descargar|mostrar|todas|todos|toda|todo|cada|adem[áa]s|tambi[ée]n|con|sin|para|por|que|como|c[oó]mo|cuando|donde|el|la|los|las|un|una|unos|unas|del|de|al|en|es|son|se|su|sus|y|o|u|si|no|m[áa]s|menos|ejemplo|dato|datos|registro|registros)\b/i;

/**
 * @param {unknown} valor
 * @returns {string}
 */
export function slug(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/**
 * @param {unknown} valor
 * @returns {boolean}
 */
export function slugValido(valor) {
  const nombre = String(valor ?? "");
  return (
    nombre.length >= 2 &&
    nombre.length <= 48 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(nombre) &&
    !RESERVADOS_API.has(nombre)
  );
}

/**
 * @param {string} texto
 * @returns {string}
 */
export function huella(texto) {
  let h = 2166136261;
  const s = String(texto || "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

/**
 * Propone un nombre de ruta a partir de la descripción.
 * "Tabla productos con campos:" -> "productos"
 * "Una API para una taquería…" -> "taqueria" (tema conocido)
 * "Necesito llevar inventario de productos" -> "productos"
 * @param {string} texto
 * @returns {string}
 */
export function proponerNombre(texto) {
  const limpio = String(texto || "").replace(/\s+/g, " ").trim();
  if (!limpio) return "mi-api";

  const dominio = DOMINIOS.find((item) => item.patron.test(limpio));
  if (dominio && slugValido(dominio.nombre)) return dominio.nombre;

  const plano = limpio
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const tomarFrase = (fraseCruda) => {
    let resto = String(fraseCruda || "")
      .trim()
      .replace(
        /^(?:gestionar|llevar|llevo|guardar|registrar|administrar|controlar|crear|hacer|armar|usar|vender|comprar)\s+/,
        ""
      )
      .trim();
    resto = resto.split(/\s+(?:con|que|donde|para|cuando|en)\s+|[,.;:]/)[0].trim();
    const palabras = resto.split(/\s+/).filter(Boolean);
    if (!palabras.length) return "";
    if (CONTENEDORES.has(palabras[0])) {
      const despues = resto.match(/^[a-z0-9-]+\s+de\s+(?:un\s+|una\s+|el\s+|la\s+|los\s+|las\s+)?([a-z][a-z0-9-]*)/);
      if (despues) return despues[1];
    }
    return palabras[0];
  };

  let frase = "";
  const porApi = plano.match(
    /\bapi\s+(?:de|del|para|sobre)\s+(?:una?\s+|el\s+|la\s+|mi\s+|tu\s+|los\s+|las\s+)?([a-z0-9][a-z0-9\s-]{1,44})/
  );
  if (porApi) frase = tomarFrase(porApi[1]);

  if (!frase) {
    const porVerbo = plano.match(
      /\b(?:llevar|llevo|gestionar|guardar|registrar|administrar|controlar)\s+(?:los\s+|las\s+|el\s+|la\s+|un\s+|una\s+|sus\s+|mis\s+)?([a-z0-9][a-z0-9\s-]{1,44})/
    );
    if (porVerbo) frase = tomarFrase(porVerbo[1]);
  }

  if (!frase) {
    const primera =
      plano
        .split("\n")
        .map((linea) => linea.trim())
        .find(Boolean) || "";
    const limpio = primera
      .replace(/^(?:quiero|necesito|hazme|crea|crear|dame)\b\s*/i, "")
      .replace(/^(?:una?|la|el|mi)\s+/i, "")
      .replace(
        /^(?:api|tabla|tablas|recurso|entidad|coleccion|lista|listado|base\s+de\s+datos)\s+(?:de\s+|del\s+|para\s+|sobre\s+)?/i,
        ""
      );
    // «Control de asistencia…»: si empieza con un contenedor, se resuelve la frase completa.
    frase = CONTENEDORES.has(limpio.split(/\s+/)[0] || "")
      ? tomarFrase(limpio)
      : limpio.split(/[\s.,:(]/)[0];
    frase = tomarFrase(frase);
  }

  const propuesto = slug(frase);
  return slugValido(propuesto) && !PALABRAS_NO_ENTIDAD.has(propuesto) ? propuesto : "mi-api";
}

/**
 * @param {string} texto
 * @returns {string}
 */
function capitalizar(texto) {
  const limpio = String(texto || "").trim();
  if (!limpio) return "API";
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

/**
 * @param {string} detalle
 * @param {string} nombre
 * @returns {"texto"|"numero"|"entero"|"booleano"|"email"|"fecha"}
 */
function tipoDe(detalle, nombre) {
  const f = `${detalle} ${nombre}`.toLowerCase();
  if (/e-?mail|correo/.test(f)) return "email";
  if (/\bfecha\b|calendario|\bdate\b|nacimiento/.test(f)) return "fecha";
  if (/s[ií]\s*o\s*no|booleano|boolean|verdadero|falso|\bbool\b/.test(f)) return "booleano";
  if (/^(activo|activa|hecha|hecho|publicado|publicada|visible|completado|completada|pagado|pagada)$/.test(nombre)) {
    return "booleano";
  }
  if (/entero|integer|existencias|stock|cantidad|unidades|prioridad|edad|a[ñn]os?|d[ií]as?|plazos?/.test(f)) return "entero";
  if (/n[uú]mero|numero|precio|monto|importe|costo|coste|total|salario|sueldo|peso|altura|nota|calificaci[oó]n|descuento|porcentaje|decimal/.test(f)) {
    return "numero";
  }
  return "texto";
}

/**
 * Parte el texto en frases cortas: por saltos de línea, viñetas y puntos
 * seguidos de mayúscula. Así una descripción en un solo párrafo también se entiende.
 * @param {string} texto
 * @returns {string[]}
 */
function partirEnFrases(texto) {
  const limpio = String(texto || "").replace(/\r/g, "").replace(/[•·]\s*/g, "\n");
  const frases = [];
  let actual = "";
  for (let i = 0; i < limpio.length; i += 1) {
    const ch = limpio[i];
    if (ch === "\n" || ch === ";") {
      if (actual.trim()) frases.push(actual.trim());
      actual = "";
      continue;
    }
    actual += ch;
    if (ch === "." || ch === "!" || ch === "?") {
      const siguiente = limpio.slice(i + 1).match(/^\s+(\S)/);
      if (!siguiente || /[A-ZÁÉÍÓÚÑ«"']/.test(siguiente[1])) {
        if (actual.trim()) frases.push(actual.trim());
        actual = "";
      }
    }
  }
  if (actual.trim()) frases.push(actual.trim());
  return frases.filter((frase) => frase.length > 1);
}

/**
 * Separa una lista de campos: comas, " y ", " e " y puntos y coma,
 * respetando lo que va dentro de paréntesis.
 * @param {string} texto
 * @returns {string[]}
 */
function partirLista(texto) {
  let limpio = String(texto || "")
    .replace(/^[-*•]\s+/, "")
    .replace(/^.{0,80}?\bcampos?\b\s*[:.]?\s*/i, "")
    .replace(/^.{0,60}?\bcon\s+(?=[a-záéíóúüñ][\wáéíóúüñ -]{1,30}\s*(?:\(|,|\s+y\s))/i, "")
    .replace(/\s*\.\s*$/, "")
    .trim();

  const partes = [];
  let actual = "";
  let nivel = 0;
  for (let i = 0; i < limpio.length; i += 1) {
    const ch = limpio[i];
    if (ch === "(" || ch === "[") nivel += 1;
    if (ch === ")" || ch === "]") nivel = Math.max(0, nivel - 1);
    const resto = limpio.slice(i);
    const separador = nivel === 0 && (ch === "," || ch === ";" || /^\s+(?:y|e)\s+/i.test(resto));
    if (separador) {
      partes.push(actual);
      actual = "";
      if (ch === "," || ch === ";") continue;
      i += resto.match(/^\s+(?:y|e)\s+/i)[0].length - 1;
      continue;
    }
    actual += ch;
  }
  if (actual.trim()) partes.push(actual);
  return partes.map((parte) => parte.trim()).filter(Boolean);
}

/**
 * Lee un campo suelto: "precio (número, obligatorio, mínimo 0)" o "nombre: texto".
 * @param {string} fragmento
 * @returns {{nombre:string,tipo:string,requerido:boolean,min?:number,max?:number}|null}
 */
function leerCampo(fragmento) {
  let pieza = String(fragmento || "").replace(/^\s*[-*•]\s+/, "").trim();
  if (!pieza) return null;

  let detalle = "";
  const parentesis = pieza.match(/\(([^)]*)\)/);
  if (parentesis) {
    detalle = parentesis[1];
    pieza = (pieza.slice(0, parentesis.index) + " " + pieza.slice(parentesis.index + parentesis[0].length)).trim();
  }
  pieza = pieza.replace(/\([^)]*\)/g, " ");
  const corte = pieza.match(/^([^:]{1,44}?)\s*:\s*(.+)$/);
  if (corte) {
    pieza = corte[1];
    detalle += " " + corte[2];
  }

  const crudo = pieza.replace(/^["'«[\]]+|["'»[\]]+$/g, "").replace(/[.\s]+$/, "").trim();
  if (!crudo) return null;
  const palabras = crudo.split(/\s+/).filter(Boolean);
  if (palabras.length > 3 && !detalle) return null;
  if (palabras.length > 1 && PALABRAS_VACIAS.test(palabras[0])) return null;
  if (PALABRAS_VACIAS.test(crudo) && palabras.length <= 1) return null;

  const nombre = slug(crudo);
  if (!nombre || nombre.length < 2 || nombre.length > 40) return null;
  if (RESERVADOS_CAMPO.has(nombre)) return null;

  const tipo = tipoDe(detalle, nombre);
  const campo = {
    nombre,
    tipo,
    requerido: /obligat|requerid|required|necesari|imprescindib/i.test(detalle),
  };
  const maximo = detalle.match(/m[aá]x(?:imo)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i);
  const minimo = detalle.match(/m[ií]n(?:imo)?\s*[:=]?\s*(-?\d+(?:[.,]\d+)?)/i);
  if (maximo) campo.max = Number(maximo[1].replace(",", "."));
  if (minimo) campo.min = Number(minimo[1].replace(",", "."));
  if (campo.min == null && (tipo === "numero" || tipo === "entero") && /no\s+puede\s+ser\s+negativ|positiv/i.test(detalle)) {
    campo.min = 0;
  }
  return campo;
}

/**
 * @param {string} texto
 * @param {{nombre:string,titulo:string,campos:object[]}} recurso
 */
function absorberCampos(texto, recurso) {
  const frases = String(texto)
    .split(/[.!?]\s+(?=[A-ZÁÉÍÓÚÑ])/)
    .map((frase) => frase.replace(/^(?:y|e|adem[áa]s|tambi[ée]n)\s+/i, ""));
  for (const frase of frases) {
    const conLista = /\(|\bcampos?\b|,|\s(?:y|e)\s/i.test(frase);
    const esDeseo = /\b(quiero|necesito|podr[ií]a|deber[ií]a|debe(?:n)?|permite|haz(?:me)?|que\s+se\s+pueda|los\s+usuarios)\b/i.test(frase);
    if (esDeseo && !conLista) continue;
    for (const parte of partirLista(frase)) {
      const campo = leerCampo(parte);
      if (!campo) continue;
      if (recurso.campos.some((existente) => existente.nombre === campo.nombre)) continue;
      recurso.campos.push(campo);
      if (recurso.campos.length >= 12) return;
    }
  }
}

/**
 * Reconoce el inicio de una tabla dentro de una frase.
 * @param {string} frase
 * @returns {{titulo:string,nombre:string,cola:string}|null}
 */
function leerCabecera(frase) {
  const m = String(frase).match(
    /^(?:las?\s+|los?\s+|el\s+|una?\s+)?(?:tablas?|recursos?|entidades?|colecciones?|listados?|listas?)\s+(.+)$/i
  );
  if (!m) return null;
  let resto = m[1].trim().replace(/^["'«]+/, "").replace(/^(?:de|del|de\s+la|de\s+los)\s+/i, "");
  const conCampos = resto.match(
    /^(.*?)\s*(?:con\s+(?:los\s+|sus\s+)?campos?|campos?)\s*:?\s*(.*)$/i
  );
  const conDosPuntos = resto.match(/^([^:]{1,60}?)\s*:\s*(.*)$/);
  let titulo = resto;
  let cola = "";
  if (conCampos) {
    titulo = conCampos[1];
    cola = conCampos[2] || "";
  } else if (conDosPuntos) {
    titulo = conDosPuntos[1];
    cola = conDosPuntos[2] || "";
  }
  titulo = titulo.replace(/["'«»]/g, "").replace(/[.:;]+$/, "").trim();
  if (!titulo || titulo.length > 60) return null;
  const nombre = slug(titulo);
  if (!nombre) return null;
  return { titulo: capitalizar(titulo), nombre, cola: String(cola || "").replace(/^[-:.\s]+/, "") };
}

/**
 * ¿La frase trae una lista de campos? Acepta viñetas, "(tipo)", la palabra
 * "campos" o un "con nombre, precio y stock" dentro de una frase corriente.
 * @param {string} frase
 * @returns {boolean}
 */
function pareceListaDeCampos(frase) {
  if (/^\s*[-*•]/.test(frase)) return true;
  if (/\bcampos?\b/i.test(frase)) return true;
  if (/\([^)]*\)/.test(frase)) return true;
  const con = String(frase).match(/\bcon\s+(.+)$/i);
  if (con && /,|\s(?:y|e)\s/i.test(con[1])) {
    const primeraPalabra = con[1].split(/\s+/)[0] || "";
    if (!PALABRAS_VACIAS.test(primeraPalabra)) return true;
  }
  return false;
}

/**
 * Reglas sueltas escritas en lenguaje natural.
 * @param {string} texto
 * @param {Array<{campos:object[]}>} recursos
 */
function aplicarReglas(texto, recursos) {
  const sinNegativos = /no\s+puede(?:n)?\s+ser\s+negativ|mayor\s+o\s+igual\s+a\s+0|no\s+acepta\s+negativ/i.test(texto);
  const NUMERICOS = ["precio", "monto", "importe", "costo", "coste", "total", "salario", "sueldo", "cantidad", "stock", "existencias", "peso", "descuento"];
  const vacios = [...texto.matchAll(/([a-záéíóúüñ][\wáéíóúüñ-]{1,24})\s+no\s+puede(?:n)?\s+(?:estar\s+)?(?:vac[ií]o|vac[ií]a|en\s+blanco)/gi)].map(
    (m) => slug(m[1])
  );
  const obligatorios = [...texto.matchAll(/([a-záéíóúüñ][\wáéíóúüñ-]{1,24})\s+(?:es|son)\s+obligatori/gi)].map((m) => slug(m[1]));
  for (const recurso of recursos) {
    for (const campo of recurso.campos) {
      if (sinNegativos && NUMERICOS.includes(campo.nombre) && campo.min == null) campo.min = 0;
      if (vacios.includes(campo.nombre) || obligatorios.includes(campo.nombre)) campo.requerido = true;
    }
  }
}

/** Límites por defecto y rangos seguros de cada API. */
export const LIMITES_POR_DEFECTO = Object.freeze({
  maxRegistrosPorRecurso: 500,
  maxBytes: 256 * 1024,
  retencionDias: 0,
});

const LIMITES_RANGOS = Object.freeze({
  maxRegistrosPorRecurso: [1, 5000],
  maxBytes: [4 * 1024, 512 * 1024],
  retencionDias: [0, 3650],
});

const LIMITES_ALIAS = {
  maxRegistrosPorRecurso: ["maxRegistrosPorRecurso", "maxRegistros", "max_registros", "registrosMaximos"],
  maxBytes: ["maxBytes", "max_bytes", "tamanoMaximo", "tamano_maximo"],
  retencionDias: ["retencionDias", "retencion", "diasRetencion", "dias_retencion"],
};

function numeroEntero(valor, defecto) {
  if (valor === undefined || valor === null || valor === "") return defecto;
  const n = typeof valor === "number" ? valor : Number(String(valor).replace(",", "."));
  return Number.isFinite(n) ? Math.trunc(n) : defecto;
}

/**
 * Recorta los límites a rangos seguros. Lo usan el taller, el navegador y la
 * generación desde una descripción. Debe dar el mismo resultado que
 * lib/limites.js (las pruebas lo comprueban).
 * @param {unknown} bruto
 */
export function normalizarLimites(bruto) {
  const datos = bruto && typeof bruto === "object" ? /** @type {Record<string, unknown>} */ (bruto) : {};
  /** @type {{maxRegistrosPorRecurso:number,maxBytes:number,retencionDias:number}} */
  const salida = { ...LIMITES_POR_DEFECTO };
  for (const clave of Object.keys(LIMITES_POR_DEFECTO)) {
    let valor;
    for (const alias of LIMITES_ALIAS[clave]) {
      if (datos[alias] !== undefined && datos[alias] !== null && datos[alias] !== "") {
        valor = datos[alias];
        break;
      }
    }
    const [minimo, maximo] = LIMITES_RANGOS[clave];
    salida[clave] = Math.min(maximo, Math.max(minimo, numeroEntero(valor, LIMITES_POR_DEFECTO[clave])));
  }
  return salida;
}

const HUELLA_TOKEN = /^[a-f0-9]{64}$/;

/**
 * Solo aceptamos una huella SHA-256 válida. El token en claro nunca llega al
 * plano ni al repositorio.
 * @param {unknown} bruto
 */
function normalizarAuth(bruto) {
  const datos = bruto && typeof bruto === "object" ? /** @type {Record<string, unknown>} */ (bruto) : {};
  const origen =
    datos.auth && typeof datos.auth === "object"
      ? /** @type {Record<string, unknown>} */ (datos.auth)
      : datos.tokenHash
        ? { hash: datos.tokenHash, modo: datos.tokenModo }
        : null;
  if (!origen) return null;
  const hash = String(origen.hash || "").trim().toLowerCase();
  if (!HUELLA_TOKEN.test(hash)) return null;
  const modo = String(origen.modo || "").trim().toLowerCase();
  return { tipo: "token", hash, modo: modo === "todo" ? "todo" : "escritura" };
}

/**
 * Límites escritos en la descripción: "máximo 200 registros", "retención de
 * 30 días" o "hasta 64 KB". Es una ayuda; el resultado se recorta igual.
 * @param {string} texto
 */
function limitesDesdeTexto(texto) {
  const limites = {};
  const registros =
    texto.match(/(?:m[aá]ximo|hasta|tope(?:\s+de)?)\s+(\d{1,5})\s+(?:registros|elementos|filas)/i) ||
    texto.match(/(\d{1,5})\s+registros\s+(?:como\s+)?m[aá]ximo/i);
  if (registros) limites.maxRegistrosPorRecurso = Number(registros[1]);
  const kb =
    texto.match(/(?:m[aá]ximo|hasta)\s+(\d{1,3})\s*(?:kb|kib)/i) ||
    texto.match(/(\d{1,3})\s*(?:kb|kib)\s+(?:como\s+)?m[aá]ximo/i);
  if (kb) limites.maxBytes = Number(kb[1]) * 1024;
  const retencion = texto.match(
    /(?:retenci[oó]n|guarda(?:r)?|conserva(?:r)?|borra(?:r)?|elimina(?:r)?)[^.\n]{0,30}?(\d{1,4})\s+d[ií]as/i
  );
  if (retencion) limites.retencionDias = Number(retencion[1]);
  return limites;
}

/**
 * Normaliza cualquier plano (de la IA, de un archivo o del lector) a la forma
 * que usa el taller. Aquí se cortan los excesos: 6 recursos y 12 campos.
 * @param {unknown} entrada
 * @param {string} nombreForzado
 * @param {string} motorNombre
 */
export function normalizar(entrada, nombreForzado, motorNombre) {
  const bruto = entrada && typeof entrada === "object" ? /** @type {Record<string, unknown>} */ (entrada) : {};
  const nombre = slug(nombreForzado);
  const lista = Array.isArray(bruto.recursos)
    ? bruto.recursos
    : Array.isArray(bruto.resources)
      ? bruto.resources
      : Array.isArray(bruto.tablas)
        ? bruto.tablas
        : [];

  /** @type {Array<{nombre:string,titulo:string,campos:object[]}>} */
  const recursos = [];
  const usados = new Set();

  for (const item of lista.slice(0, 8)) {
    if (!item || typeof item !== "object") continue;
    const origen = /** @type {Record<string, unknown>} */ (item);
    let nombreRecurso = slug(origen.nombre || origen.name || origen.tabla || "");
    if (!nombreRecurso || RESERVADOS_CAMPO.has(nombreRecurso)) continue;
    if (usados.has(nombreRecurso)) nombreRecurso = `${nombreRecurso}-2`.slice(0, 40);
    if (usados.has(nombreRecurso)) continue;
    usados.add(nombreRecurso);

    const crudos = Array.isArray(origen.campos)
      ? origen.campos
      : Array.isArray(origen.fields)
        ? origen.fields
        : [];
    /** @type {object[]} */
    const campos = [];
    const camposUsados = new Set();
    for (const campo of crudos.slice(0, 16)) {
      if (!campo || typeof campo !== "object") continue;
      const c = /** @type {Record<string, unknown>} */ (campo);
      const nombreCampo = slug(c.nombre || c.name || "");
      if (!nombreCampo || RESERVADOS_CAMPO.has(nombreCampo) || camposUsados.has(nombreCampo)) continue;
      camposUsados.add(nombreCampo);
      const tipoTexto = String(c.tipo || c.type || "texto").toLowerCase();
      const tipo = TIPOS.includes(tipoTexto) ? tipoTexto : "texto";
      /** @type {{nombre:string,tipo:string,requerido:boolean,min?:number,max?:number,valores?:string[]}} */
      const limpio = {
        nombre: nombreCampo,
        tipo,
        requerido: Boolean(c.requerido ?? c.required ?? c.obligatorio),
      };
      if (typeof c.min === "number" && Number.isFinite(c.min)) limpio.min = c.min;
      if (typeof c.max === "number" && Number.isFinite(c.max)) limpio.max = c.max;
      if (Array.isArray(c.valores)) {
        const valores = c.valores.map((v) => String(v).slice(0, 40)).filter(Boolean).slice(0, 12);
        if (valores.length) limpio.valores = valores;
      }
      if (tipo === "texto" && limpio.max == null) limpio.max = 500;
      if (tipo === "email" && limpio.max == null) limpio.max = 160;
      if ((tipo === "texto" || tipo === "email") && limpio.min != null) {
        limpio.min = Math.max(0, Math.trunc(limpio.min));
      }
      campos.push(limpio);
    }
    if (!campos.length) {
      campos.push({ nombre: "titulo", tipo: "texto", requerido: true, min: 1, max: 120 });
    }
    recursos.push({
      nombre: nombreRecurso,
      titulo: capitalizar(String(origen.titulo || origen.title || nombreRecurso).slice(0, 60)),
      campos,
    });
    if (recursos.length === 6) break;
  }

  if (!recursos.length) {
    recursos.push({
      nombre: "registros",
      titulo: "Registros",
      campos: [
        { nombre: "titulo", tipo: "texto", requerido: true, min: 1, max: 120 },
        { nombre: "detalle", tipo: "texto", requerido: false, max: 2000 },
      ],
    });
  }

  return {
    nombre,
    titulo: capitalizar(String(bruto.titulo || nombre.replace(/-/g, " ")).slice(0, 80)),
    resumen: String(bruto.resumen || bruto.summary || "").replace(/\s+/g, " ").trim().slice(0, 280),
    soloLectura: Boolean(bruto.soloLectura || bruto.solo_lectura),
    motor: String(motorNombre || "incluido").slice(0, 24),
    limites: normalizarLimites(bruto.limites),
    auth: normalizarAuth(bruto),
    recursos,
  };
}

/**
 * Lee una descripción en español y arma el plano. Sin claves y sin internet.
 *
 * Orden de lectura:
 *  1. Descripción detallada («Tabla productos con campos: …»): se respeta tal
 *     cual y solo se completan los campos típicos que falten en cada tabla.
 *  2. Idea breve sin tablas explícitas: si menciona un tema conocido
 *     (taquería, tienda, gimnasio…) se proponen sus tablas típicas; si no,
 *     las entidades mencionadas en lenguaje natural («llevar inventario de
 *     productos», «gestionar clientes con nombre y correo»).
 * @param {string} descripcion
 * @param {string} nombre
 */
export function analizar(descripcion, nombre) {
  const texto = String(descripcion || "").replace(/\r/g, "");
  const frases = partirEnFrases(texto);
  /** @type {Array<{nombre:string,titulo:string,campos:any[]}>} */
  const recursos = [];
  const deCabecera = new Set();
  /** @type {{nombre:string,titulo:string,campos:any[]}|null} */
  let actual = null;

  // ¿La descripción empieza hablando de una cosa? "Una API de recetas con ..."
  const sugerencia = texto.match(/\bapi\s+(?:de|del|para|sobre|que\s+guarde)\s+([a-záéíóúüñ][\wáéíóúüñ]{2,20})/i);

  const asegurar = () => {
    if (!actual) {
      const titulo = sugerencia ? sugerencia[1] : nombre.replace(/-/g, " ");
      actual = { nombre: slug(titulo) || "registros", titulo: capitalizar(titulo), campos: [] };
      recursos.push(actual);
    }
    return actual;
  };

  for (const frase of frases) {
    const cabecera = leerCabecera(frase);
    if (cabecera) {
      actual = { nombre: cabecera.nombre, titulo: cabecera.titulo, campos: [] };
      recursos.push(actual);
      deCabecera.add(actual.nombre);
      if (cabecera.cola) absorberCampos(cabecera.cola, actual);
      continue;
    }
    if (pareceListaDeCampos(frase)) {
      absorberCampos(frase, asegurar());
    }
  }

  const explicitos = recursos.filter((recurso) => deCabecera.has(recurso.nombre));
  const fantasma = recursos.find((recurso) => !deCabecera.has(recurso.nombre)) || null;
  const camposDelFantasma = fantasma ? fantasma.campos : [];
  const camposDeVerdad = camposDelFantasma.filter((campo) => !esNombreDeEntidad(campo.nombre));
  const camposDeEntidad = camposDelFantasma.filter((campo) => esNombreDeEntidad(campo.nombre));

  let finales;
  if (explicitos.length) {
    // Descripción detallada: manda el texto, tal cual se escribió.
    finales = explicitos;
  } else {
    const dominio = dominioDe(texto);
    if (dominio) {
      finales = dominio.recursos;
      adjuntarDondeCorresponda(finales, camposDeVerdad);
    } else {
      const naturales = entidadesNaturales(texto);
      if (naturales.length) {
        finales = naturales.map((nombreEntidad) => ({
          nombre: nombreEntidad,
          titulo: capitalizar(nombreEntidad),
          campos: [],
        }));
        adjuntarDondeCorresponda(finales, camposDeVerdad);
      } else if (camposDeEntidad.length) {
        finales = camposDeEntidad.map((campo) => ({
          nombre: campo.nombre,
          titulo: capitalizar(campo.nombre),
          campos: [],
        }));
        adjuntarDondeCorresponda(finales, camposDeVerdad);
      } else {
        finales = recursos;
      }
    }
  }

  // Completar en automático los campos típicos que falten en cada tabla.
  for (const recurso of finales) enriquecerConTipicos(recurso);

  // Si una tabla se quedó sin campos, le damos dos útiles.
  for (const recurso of finales) {
    if (!recurso.campos.length) {
      recurso.campos.push(
        { nombre: "titulo", tipo: "texto", requerido: true, min: 1, max: 120 },
        { nombre: "detalle", tipo: "texto", requerido: false, max: 2000 }
      );
    }
  }

  aplicarReglas(texto, finales);

  const soloLectura = /s[oó]lo\s+lectura|solo\s+consultar|sin\s+(escritura|borrar|crear|actualizar)/i.test(texto);
  const plano = normalizar(
    {
      titulo: capitalizar(String(nombre || "").replace(/-/g, " ")),
      resumen: texto.replace(/\s+/g, " ").trim().slice(0, 280),
      soloLectura,
      limites: limitesDesdeTexto(texto),
      recursos: finales,
    },
    nombre,
    "incluido"
  );
  return { ...plano, huella: huella(texto) };
}

/**
 * Normaliza la lista de recursos para el recordatorio de conexión: acepta
 * nombres sueltos («productos») u objetos del plano ({ nombre, titulo, campos }).
 * @param {*} recursos
 */
function recursosDelRecordatorio(recursos) {
  const vistos = new Set();
  const salida = [];
  for (const recurso of Array.isArray(recursos) ? recursos : []) {
    const item =
      typeof recurso === "string"
        ? { nombre: recurso, titulo: "", campos: [] }
        : {
            nombre: recurso && typeof recurso === "object" ? String(recurso.nombre || "") : "",
            titulo: recurso && typeof recurso === "object" ? String(recurso.titulo || "") : "",
            campos:
              recurso && typeof recurso === "object" && Array.isArray(recurso.campos) ? recurso.campos : [],
          };
    const nombre = item.nombre.trim();
    if (!nombre || /[\s/]/.test(nombre) || vistos.has(nombre)) continue;
    vistos.add(nombre);
    salida.push({ nombre, titulo: item.titulo.trim(), campos: item.campos });
  }
  return salida;
}

/**
 * Recordatorio listo para pegar en la IA que construye tu aplicación, para
 * que conecte esa app con una API ya creada en este taller.
 *
 * Es una función pura (sin DOM, sin red): la misma string la usan la tarjeta
 * que aparece al terminar de publicar y el botón «Conectar con IA» del
 * catálogo. Por seguridad NUNCA incluye el token real: solo el marcador
 * <TU_TOKEN> y la nota de guardarlo como secreto del servidor.
 *
 * @param {{nombre?:string, titulo?:string, base?:string, openapi?:string,
 *   documentacion?:string, recursos?:any[], soloLectura?:boolean,
 *   requiereToken?:boolean, protegida?:boolean, modoToken?:string}} opciones
 * @returns {string}
 */
export function textoRecordatorioIa(opciones) {
  const o = opciones && typeof opciones === "object" ? opciones : {};
  const nombre = String(o.nombre || "").trim();
  const base = String(o.base || (nombre ? "/api/" + nombre : "")).trim().replace(/\/+$/, "");
  const openapi = String(o.openapi || base + "/openapi.json").trim();
  const documentacion = String(o.documentacion || "").trim();
  const recursos = recursosDelRecordatorio(o.recursos);
  const soloLectura = Boolean(o.soloLectura);
  const requiereToken = Boolean(o.requiereToken || o.protegida);
  const modoToken = o.modoToken === "todo" ? "todo" : "escritura";

  const lineas = [
    "Conecta esta aplicación a mi API ya creada en el taller «Generador de APIs Gratuitas». No crees otra API ni otra base de datos nueva: usa esta API REST existente como backend.",
    "",
  ];
  const tituloApi = [String(o.titulo || "").trim(), nombre].filter(Boolean).join(" · ");
  if (tituloApi) lineas.push("API: " + tituloApi);
  if (base) lineas.push("Dirección base: " + base);
  if (openapi) {
    lineas.push("Especificación OpenAPI (léela para conocer los campos exactos de cada recurso): " + openapi);
  }
  if (documentacion) lineas.push("Documentación: " + documentacion);

  lineas.push("", "Recursos disponibles:");
  if (recursos.length) {
    for (const recurso of recursos) {
      const rutaBase = base + "/" + recurso.nombre;
      const etiqueta =
        recurso.titulo && recurso.titulo !== recurso.nombre
          ? recurso.nombre + " (" + recurso.titulo + ")"
          : recurso.nombre;
      lineas.push(
        soloLectura
          ? "- " + etiqueta + ": GET " + rutaBase + " · GET " + rutaBase + "/{id}"
          : "- " +
              etiqueta +
              ": GET " +
              rutaBase +
              " · POST " +
              rutaBase +
              " · GET " +
              rutaBase +
              "/{id} · PUT " +
              rutaBase +
              "/{id} · DELETE " +
              rutaBase +
              "/{id}"
      );
    }
  } else {
    lineas.push("- Lee la lista completa de recursos y sus campos en el openapi.json de arriba.");
  }

  lineas.push("", "Forma de las respuestas:");
  lineas.push("- Listar: { \"datos\": [...], \"total\": 0 }");
  if (soloLectura) {
    lineas.push("- Ver un registro: { \"dato\": {...} }");
  } else {
    lineas.push("- Crear, ver, actualizar o borrar: { \"dato\": {...} }");
  }
  lineas.push("- Error: { \"error\": \"...\" } con el código HTTP correspondiente.");
  lineas.push("- Filtros útiles al listar: ?buscar=texto&limite=20&desde=0");

  lineas.push(
    "",
    requiereToken
      ? "Token: esta API pide token para " +
          (modoToken === "todo" ? "leer y escribir" : "escribir") +
          ". Envíalo como Authorization: Bearer <TU_TOKEN> o X-API-Token: <TU_TOKEN>. Guarda el token real como variable de entorno/secreto en tu servidor: no lo pegues en el código público de una app web ni lo compartas en capturas."
      : "Token: esta API no pide token."
  );
  if (soloLectura) {
    lineas.push(
      "Ojo: esta API es de solo lectura, así que no intentes crear, editar ni borrar registros."
    );
  }

  lineas.push(
    "",
    "Qué debes hacer:",
    "1. Usa la dirección base como configuración de la app (por ejemplo, una variable API_BASE_URL), no datos simulados guardados en el navegador.",
    "2. Conecta las pantallas de esta aplicación con los recursos de arriba: " +
      (soloLectura
        ? "solo lectura (listar y ver registros)."
        : "listar, crear, ver, editar y borrar, según corresponda a cada pantalla."),
    "3. Antes de enviar datos, revisa en el openapi.json el nombre exacto y el tipo de cada campo.",
    "4. Muestra un mensaje claro cuando la API responda con {error} o con un código HTTP de error."
  );

  return lineas.join("\n");
}

/**
 * Ejemplo breve en JavaScript (fetch) para conectar a mano, por si no
 * quieres pedírselo a una IA. Usa el primer recurso y, si se conocen sus
 * campos, incluye un cuerpo de ejemplo con ellos.
 *
 * @param {{nombre?:string, base?:string, recursos?:any[], soloLectura?:boolean,
 *   requiereToken?:boolean, protegida?:boolean}} opciones
 * @returns {string}
 */
export function ejemploJavascriptIa(opciones) {
  const o = opciones && typeof opciones === "object" ? opciones : {};
  const nombre = String(o.nombre || "").trim();
  const base = String(o.base || (nombre ? "/api/" + nombre : "")).trim().replace(/\/+$/, "");
  const recursos = recursosDelRecordatorio(o.recursos);
  const primero = recursos[0] || { nombre: "recursos", titulo: "", campos: [] };
  const soloLectura = Boolean(o.soloLectura);
  const requiereToken = Boolean(o.requiereToken || o.protegida);

  const valorEjemplo = (campo) => {
    const tipo = campo && typeof campo === "object" ? String(campo.tipo || "texto") : "texto";
    if (tipo === "numero" || tipo === "entero") return "0";
    if (tipo === "booleano") return "false";
    if (tipo === "fecha") return '"2026-01-01"';
    return '"Ejemplo"';
  };
  const cuerpo = primero.campos.length
    ? "{\n" +
      primero.campos
        .map((campo) => "      " + campo.nombre + ": " + valorEjemplo(campo))
        .join(",\n") +
      "\n    }"
    : "{ /* rellena los campos exactos de «" + primero.nombre + "» según el openapi.json */ }";

  const lineas = [
    "// JavaScript (fetch nativo): conecta tu app con tu API ya creada",
    'const API_BASE = "' + base + '";',
  ];
  if (requiereToken) {
    lineas.push(
      "// Tu token real va solo en tu servidor (variable de entorno), nunca en una app web pública:",
      'const TOKEN = ""; // <-- pega aquí tu token solo si el código corre en tu servidor'
    );
  }
  lineas.push(
    'const cabeceras = { Accept: "application/json"' +
      (requiereToken ? ', ...(TOKEN ? { Authorization: "Bearer " + TOKEN } : {})' : "") +
      " };",
    "",
    "// Listar «" + primero.nombre + "» (con búsqueda sin acentos: ?buscar=texto)",
    'const lista = await fetch(API_BASE + "/' + primero.nombre + '?buscar=", { headers: cabeceras }).then((r) => r.json());',
    "console.log(lista.datos, lista.total);"
  );
  if (!soloLectura) {
    lineas.push(
      "",
      "// Crear un registro de «" + primero.nombre + "»",
      'const nuevo = await fetch(API_BASE + "/' + primero.nombre + '", {',
      '  method: "POST",',
      '  headers: { ...cabeceras, "Content-Type": "application/json" },',
      "  body: JSON.stringify(" + cuerpo + "),",
      '}).then((r) => r.json());',
      "console.log(nuevo.dato);"
    );
  }
  return lineas.join("\n");
}
