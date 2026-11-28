import { fileURLToPath } from "node:url";
import express from "express";
import authRoutes from "./routes/auth.js";

const app = express();
app.use(express.json());

app.get("/salud", (_req, res) => res.json({ servicio: "auth-service", estado: "activo" }));
// Documentación OpenAPI de este servicio (el gateway la muestra en /docs).
app.get("/openapi.yaml", (_req, res) => {
  res.type("text/yaml").sendFile(fileURLToPath(new URL("./openapi.yaml", import.meta.url)));
});
app.use("/api/auth", authRoutes);

export default app;
