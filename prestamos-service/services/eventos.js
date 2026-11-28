// Publicación de eventos en Redis pub/sub (comunicación asíncrona).
// prestamos-service no sabe quién escucha: hoy es notificaciones-service,
// mañana podría ser otro servicio sin tocar este código.
import { redis } from "../db/redis.js";

export const CANAL_EVENTOS = "biblioteca:eventos";

export async function publicarEvento(tipo, datos) {
  try {
    await redis.publish(CANAL_EVENTOS, JSON.stringify({
      tipo,
      fecha: new Date().toISOString(),
      datos,
    }));
  } catch (error) {
    // Un evento perdido no debe deshacer un préstamo ya registrado.
    console.error(`[eventos] No se pudo publicar ${tipo}:`, error.message);
  }
}
