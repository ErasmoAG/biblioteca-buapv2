// Candado (lock) distribuido con Redis: SET clave valor NX PX.
// Reemplaza al "SELECT ... FOR UPDATE" sobre el usuario que usaba la v1:
// como los datos ya no están en una sola base, el candado vive en Redis.
// Evita, por ejemplo, que dos préstamos simultáneos al mismo prestatario
// superen el límite de 15.
import { randomUUID } from "node:crypto";
import { redis } from "../db/redis.js";

const DURACION_MS = 15000; // si el servicio se cae, el candado expira solo

// Solo borra el candado si sigue siendo nuestro (comparando el token).
const SCRIPT_LIBERAR = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  end
  return 0`;

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

export async function conCandado(clave, operacion) {
  const token = randomUUID();
  let obtenido;
  try {
    obtenido = await redis.set(clave, token, {
      condition: "NX",
      expiration: { type: "PX", value: DURACION_MS },
    });
  } catch (error) {
    console.error("[candado] Redis no respondió:", error.message);
    throw errorHttp(503, "No se pudo procesar la operación en este momento. Intenta más tarde.");
  }
  if (obtenido !== "OK") {
    throw errorHttp(409, "Ya se está procesando otra operación para este prestatario. Intenta de nuevo en unos segundos.");
  }

  try {
    return await operacion();
  } finally {
    await redis
      .eval(SCRIPT_LIBERAR, { keys: [clave], arguments: [token] })
      .catch((error) => console.error("[candado] No se pudo liberar:", error.message));
  }
}
