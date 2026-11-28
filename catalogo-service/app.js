import { fileURLToPath } from "node:url";
import express from "express";
import materialesRoutes from "./routes/materiales.js";
import internalRoutes from "./routes/internal.js";

const app = express();
app.use(express.json());

app.get("/salud", (_req, res) => res.json({ servicio: "catalogo-service", estado: "activo" }));
// Documentación OpenAPI de este servicio (el gateway la muestra en /docs).
app.get("/openapi.yaml", (_req, res) => {
  res.type("text/yaml").sendFile(fileURLToPath(new URL("./openapi.yaml", import.meta.url)));
});
app.use("/api/materiales", materialesRoutes);      // pública (vía gateway, con JWT)
app.use("/internal/materiales", internalRoutes);   // solo entre microservicios

export default app;
