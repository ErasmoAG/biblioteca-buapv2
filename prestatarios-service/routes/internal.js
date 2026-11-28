// Rutas internas: no pasan por el gateway. Las llama prestamos-service
// con la cabecera x-clave-interna.
import { Router } from "express";
import { verificarClaveInterna } from "../middleware/claveInterna.js";
import { opcionesParaPrestamo, paraPrestamo } from "../controllers/prestatariosController.js";

const router = Router();

router.use(verificarClaveInterna);
router.get("/", opcionesParaPrestamo);
router.get("/:id", paraPrestamo);

export default router;
