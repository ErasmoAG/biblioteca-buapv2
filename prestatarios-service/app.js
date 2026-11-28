import { fileURLToPath } from "node:url";
import express from "express";
import prestatariosRoutes from "./routes/prestatarios.js";
import internalRoutes from "./routes/internal.js";

const app = express();
app.use(express.json());

app.get("/salud", (_req, res) => res.json({ servicio: "prestatarios-service", estado: "activo" }));
// Documentación OpenAPI de este servicio (el gateway la muestra en /docs).
app.get("/openapi.yaml", (_req, res) => {
  res.type("text/yaml").sendFile(fileURLToPath(new URL("./openapi.yaml", import.meta.url)));
});
// Se conserva la ruta /api/usuarios para que el cliente React no cambie.
app.use("/api/usuarios", prestatariosRoutes);         // pública (vía gateway, con JWT)
app.use("/internal/prestatarios", internalRoutes);    // solo entre microservicios

export default app;
