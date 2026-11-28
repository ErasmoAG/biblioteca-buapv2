// Clientes HTTP hacia los otros microservicios (comunicación síncrona).
// Usan las rutas /internal/* con la clave compartida CLAVE_INTERNA.
const CATALOGO_URL = process.env.CATALOGO_URL || "http://catalogo-service:3002";
const PRESTATARIOS_URL = process.env.PRESTATARIOS_URL || "http://prestatarios-service:3003";

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

async function llamar(nombreServicio, url, { method = "GET", body } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-clave-interna": process.env.CLAVE_INTERNA || "",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw errorHttp(503, `El servicio de ${nombreServicio} no está disponible en este momento. Intenta más tarde.`);
  }

  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    // Errores de negocio (404, 409, 400) se reenvían tal cual al usuario.
    if (respuesta.status >= 400 && respuesta.status < 500 && respuesta.status !== 403) {
      throw errorHttp(respuesta.status, datos.error || `Error en el servicio de ${nombreServicio}.`);
    }
    throw errorHttp(503, `El servicio de ${nombreServicio} respondió con un error.`);
  }
  return datos;
}

export const catalogo = {
  async obtenerMaterial(id) {
    return (await llamar("catálogo", `${CATALOGO_URL}/internal/materiales/${id}`)).material;
  },
  async buscarPrestables(busqueda) {
    const url = `${CATALOGO_URL}/internal/materiales/prestables?search=${encodeURIComponent(busqueda)}`;
    return (await llamar("catálogo", url)).materiales;
  },
  // Descuenta un ejemplar (paso de la saga de préstamo).
  async reservarEjemplar(id) {
    return (await llamar("catálogo", `${CATALOGO_URL}/internal/materiales/${id}/reservar`, { method: "POST" })).material;
  },
  // Regresa un ejemplar (devolución o compensación).
  liberarEjemplar(id) {
    return llamar("catálogo", `${CATALOGO_URL}/internal/materiales/${id}/liberar`, { method: "POST" });
  },
};

export const prestatarios = {
  async obtener(id) {
    return (await llamar("prestatarios", `${PRESTATARIOS_URL}/internal/prestatarios/${id}`)).prestatario;
  },
  async buscar(busqueda) {
    const url = `${PRESTATARIOS_URL}/internal/prestatarios?search=${encodeURIComponent(busqueda)}`;
    return (await llamar("prestatarios", url)).prestatarios;
  },
};
