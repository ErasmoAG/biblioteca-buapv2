// Cliente HTTP hacia prestamos-service (comunicación síncrona entre servicios).
const PRESTAMOS_URL = process.env.PRESTAMOS_URL || "http://prestamos-service:3004";

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

// Devuelve { [idPrestatario]: { prestamos_activos, prestamos_vencidos, adeudo_pendiente } }
export async function obtenerResumenPrestamos(ids) {
  if (!ids.length) return {};
  let respuesta;
  try {
    respuesta = await fetch(`${PRESTAMOS_URL}/internal/prestamos/resumen-prestatarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-clave-interna": process.env.CLAVE_INTERNA || "",
      },
      body: JSON.stringify({ ids }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw errorHttp(503, "El servicio de préstamos no está disponible en este momento.");
  }
  if (!respuesta.ok) {
    throw errorHttp(503, "El servicio de préstamos respondió con un error.");
  }
  const datos = await respuesta.json();
  return datos.resumen || {};
}
