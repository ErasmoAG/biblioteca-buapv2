// API GATEWAY: único punto de entrada para el cliente React.
// 1) Valida el JWT (y que no esté en la lista negra de Redis).
// 2) Reenvía la petición al microservicio que corresponde según la ruta.
// Las rutas /internal/* de los servicios nunca se exponen aquí.
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import { createProxyMiddleware } from "http-proxy-middleware";
import { autenticar } from "./middleware/autenticar.js";
import { SERVICIOS } from "./servicios.js";

const app = express();
app.use(cors());

app.get("/", (_req, res) => {
  res.json({
    mensaje: "API Gateway de la Biblioteca BUAP funcionando",
    documentacion: "http://localhost:3000/docs",
  });
});

// ---------- Documentación OpenAPI (Swagger UI) ----------
// Cada microservicio publica su propio openapi.yaml. El gateway los trae y
// los muestra juntos en /docs con un selector de servicio.
app.get("/docs/specs/:servicio", async (req, res) => {
  if (req.params.servicio === "gateway") {
    return res.type("text/yaml").sendFile(fileURLToPath(new URL("./openapi.yaml", import.meta.url)));
  }
  const servicio = SERVICIOS.find((s) => s.clave === req.params.servicio);
  if (!servicio) return res.status(404).json({ error: "Servicio no encontrado." });
  try {
    const respuesta = await fetch(`${servicio.url}/openapi.yaml`, { signal: AbortSignal.timeout(3000) });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    res.type("text/yaml").send(await respuesta.text());
  } catch {
    res.status(503).json({ error: `El servicio de ${servicio.nombre} no está disponible.` });
  }
});

app.use("/docs", swaggerUi.serve, swaggerUi.setup(null, {
  explorer: true,
  customSiteTitle: "Biblioteca BUAP v2 — API",
  swaggerOptions: {
    urls: [
      { name: "api-gateway", url: "/docs/specs/gateway" },
      ...SERVICIOS.map((s) => ({ name: `${s.clave}-service`, url: `/docs/specs/${s.clave}` })),
    ],
    persistAuthorization: true, // el token pegado en "Authorize" sirve para todos los servicios
  },
}));

// Estado de cada microservicio (útil para la demostración).
app.get("/api/salud", async (_req, res) => {
  const estado = {};
  await Promise.all(SERVICIOS.map(async ({ nombre, url }) => {
    try {
      const respuesta = await fetch(`${url}/salud`, { signal: AbortSignal.timeout(2000) });
      estado[nombre] = respuesta.ok ? "activo" : `error ${respuesta.status}`;
    } catch {
      estado[nombre] = "sin respuesta";
    }
  }));
  res.json({ gateway: "activo", servicios: estado });
});

app.use("/api", autenticar);

// Un proxy por microservicio. pathFilter conserva la ruta completa
// (/api/materiales/5 llega igual a catalogo-service).
for (const { nombre, prefijo, url } of SERVICIOS) {
  app.use(createProxyMiddleware({
    target: url,
    pathFilter: prefijo,
    on: {
      error: (error, _req, res) => {
        console.error(`[gateway] ${nombre} no respondió:`, error.code || error.message);
        if (res.headersSent || typeof res.writeHead !== "function") return;
        res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({
          error: `El servicio de ${nombre} no está disponible en este momento. Intenta más tarde.`,
        }));
      },
    },
  }));
}

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Ruta no encontrada." });
});

export default app;
