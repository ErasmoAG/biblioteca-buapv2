// Protege las rutas /internal/*: solo otros microservicios (que conocen la
// clave compartida CLAVE_INTERNA) pueden llamarlas. El gateway no las expone.
export function verificarClaveInterna(req, res, next) {
  if (!process.env.CLAVE_INTERNA || req.headers["x-clave-interna"] !== process.env.CLAVE_INTERNA) {
    return res.status(403).json({ error: "Acceso interno no autorizado." });
  }
  next();
}
