// RUTAS: la "ventanilla" que recibe las peticiones (vía gateway) y llama a la lógica.
import { Router } from "express";
import {
  cerrarSesion,
  iniciarSesion,
  obtenerEstadoRegistro,
  obtenerUsuario,
  registrarBibliotecario,
} from "../services/authService.js";
import { verificarToken } from "../middleware/verificarToken.js";

const router = Router();

function responderError(res, error, mensaje) {
  if (error.status) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error(mensaje, error);
  return res.status(500).json({ error: "Error del servidor. Intenta de nuevo." });
}

// El alta pública depende del entorno y de REGISTRO_BIBLIOTECARIOS_HABILITADO.
router.get("/registro-disponible", async (_req, res) => {
  try {
    res.json(await obtenerEstadoRegistro());
  } catch (error) {
    responderError(res, error, "Error al consultar el estado del registro:");
  }
});

router.post("/registro", async (req, res) => {
  try {
    res.status(201).json(await registrarBibliotecario(req.body));
  } catch (error) {
    responderError(res, error, "Error al registrar al bibliotecario:");
  }
});

// POST /api/auth/login  ->  { email, password }  ->  { token, usuario }
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    res.json(await iniciarSesion(email, password));
  } catch (error) {
    responderError(res, error, "Error al iniciar sesión:");
  }
});

// GET /api/auth/me  ->  devuelve quién es el usuario del token (ruta protegida)
router.get("/me", verificarToken, async (req, res) => {
  try {
    const usuario = await obtenerUsuario(req.usuarioId);
    if (!usuario) {
      return res.status(401).json({ error: "Usuario no encontrado." });
    }
    res.json({ usuario });
  } catch (error) {
    responderError(res, error, "Error al consultar la sesión:");
  }
});

// POST /api/auth/logout  ->  agrega el token a la lista negra de Redis
router.post("/logout", verificarToken, async (req, res) => {
  try {
    await cerrarSesion(req.sesion);
    res.json({ mensaje: "Sesión cerrada." });
  } catch (error) {
    responderError(res, error, "Error al cerrar sesión:");
  }
});

export default router;
