// Validación centralizada del JWT. Si el token es inválido, expiró o fue
// cerrado con logout (está en la lista negra de Redis), la petición no llega
// a ningún microservicio.
import jwt from "jsonwebtoken";
import { redis } from "../redis.js";
import { RUTAS_PUBLICAS } from "../servicios.js";

function esPublica(req) {
  const ruta = req.originalUrl.split("?")[0];
  return req.method === "OPTIONS"
    || RUTAS_PUBLICAS.some((r) => r.metodo === req.method && r.ruta === ruta);
}

export async function autenticar(req, res, next) {
  if (esPublica(req)) return next();

  const cabecera = req.headers.authorization || "";
  const token = cabecera.startsWith("Bearer ") ? cabecera.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: "Necesitas iniciar sesión." });
  }

  let datos;
  try {
    datos = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Tu sesión expiró. Inicia sesión de nuevo." });
  }

  try {
    if (datos.jti && await redis.exists(`lista_negra:${datos.jti}`)) {
      return res.status(401).json({ error: "Tu sesión fue cerrada. Inicia sesión de nuevo." });
    }
  } catch (error) {
    console.error("[gateway] No se pudo consultar Redis:", error.message);
    return res.status(503).json({ error: "No se pudo verificar la sesión. Intenta más tarde." });
  }

  next();
}
