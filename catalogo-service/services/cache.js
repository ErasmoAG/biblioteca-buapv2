// Patrón CACHE-ASIDE con Redis para las consultas del catálogo.
//   1. Se busca la respuesta en Redis.
//   2. Si no está (miss), se consulta PostgreSQL y se guarda con un TTL.
//   3. Cualquier cambio en el catálogo invalida la caché.
//
// Para invalidar sin buscar clave por clave, todas las claves incluyen un
// número de versión (catalogo:version). Al cambiar algo se incrementa la
// versión y las claves viejas dejan de usarse y expiran solas por su TTL.
// Si Redis falla, el catálogo sigue funcionando directo contra la base.
import { redis } from "../db/redis.js";

export const TTL_LISTADO = 60;
export const TTL_CATEGORIAS = 300;

async function claveVersionada(clave) {
  const version = (await redis.get("catalogo:version")) || "0";
  return `catalogo:v${version}:${clave}`;
}

export async function conCache(clave, ttlSegundos, cargarDesdeBase) {
  let claveFinal = null;
  try {
    claveFinal = await claveVersionada(clave);
    const guardado = await redis.get(claveFinal);
    if (guardado) {
      console.log(`[cache] HIT  ${claveFinal}`);
      return JSON.parse(guardado);
    }
    console.log(`[cache] MISS ${claveFinal}`);
  } catch (error) {
    console.error("[cache] No se pudo leer Redis:", error.message);
  }

  const datos = await cargarDesdeBase();

  if (claveFinal) {
    try {
      await redis.set(claveFinal, JSON.stringify(datos), {
        expiration: { type: "EX", value: ttlSegundos },
      });
    } catch (error) {
      console.error("[cache] No se pudo guardar en Redis:", error.message);
    }
  }
  return datos;
}

export async function invalidarCache() {
  try {
    await redis.incr("catalogo:version");
  } catch (error) {
    console.error("[cache] No se pudo invalidar Redis:", error.message);
  }
}
