// Rutas internas: no pasan por el gateway. Las llama prestamos-service
// con la cabecera x-clave-interna.
import { Router } from "express";
import { verificarClaveInterna } from "../middleware/claveInterna.js";
import { detalle, liberar, prestables, reservar } from "../controllers/materialesController.js";

const router = Router();

router.use(verificarClaveInterna);
router.get("/prestables", prestables);
router.get("/:id", detalle);
router.post("/:id/reservar", reservar);
router.post("/:id/liberar", liberar);

export default router;
