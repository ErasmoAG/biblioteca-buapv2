// Ruta interna: no pasa por el gateway. La llama prestatarios-service
// con la cabecera x-clave-interna.
import { Router } from "express";
import { verificarClaveInterna } from "../middleware/claveInterna.js";
import { resumenPrestatarios } from "../controllers/prestamosController.js";

const router = Router();

router.use(verificarClaveInterna);
router.post("/resumen-prestatarios", resumenPrestatarios);

export default router;
