import { fileURLToPath } from "node:url";
import express from "express";
import prestamosRoutes from "./routes/prestamos.js";
import internalRoutes from "./routes/internal.js";

const app = express();
app.use(express.json());

app.get("/salud", (_req, res) => res.json({ servicio: "prestamos-service", estado: "activo" }));
// Documentación OpenAPI de este servicio (el gateway la muestra en /docs).
app.get("/openapi.yaml", (_req, res) => {
  res.type("text/yaml").sendFile(fileURLToPath(new URL("./openapi.yaml", import.meta.url)));
});
app.use("/api/prestamos", prestamosRoutes);        // pública (vía gateway, con JWT)
app.use("/internal/prestamos", internalRoutes);    // solo entre microservicios

export default app;
