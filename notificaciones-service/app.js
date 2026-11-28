// NOTIFICACIONES-SERVICE: se suscribe al canal de eventos de Redis y
// convierte cada evento en un aviso. En un sistema real enviaría un correo;
// aquí se imprime en el log y se guardan los últimos 50 avisos en Redis.
import { fileURLToPath } from "node:url";
import express from "express";
import { redis } from "./redis.js";
import { verificarToken } from "./middleware/verificarToken.js";
import { redactarAviso } from "./avisos.js";

const CANAL_EVENTOS = "biblioteca:eventos";
const LISTA_AVISOS = "notificaciones:recientes";
const MAX_AVISOS = 50;

// Pub/sub necesita una conexión dedicada a escuchar.
const suscriptor = redis.duplicate();
suscriptor.on("error", (error) => console.error("[redis-sub]", error.message));
await suscriptor.connect();
await suscriptor.subscribe(CANAL_EVENTOS, async (mensaje) => {
  try {
    const evento = JSON.parse(mensaje);
    const aviso = { tipo: evento.tipo, fecha: evento.fecha, mensaje: redactarAviso(evento) };
    console.log(`[notificación] ${aviso.mensaje}`);
    await redis.lPush(LISTA_AVISOS, JSON.stringify(aviso));
    await redis.lTrim(LISTA_AVISOS, 0, MAX_AVISOS - 1);
  } catch (error) {
    console.error("[notificaciones] Evento inválido:", error.message);
  }
});
console.log(`Suscrito al canal ${CANAL_EVENTOS}`);

const app = express();

app.get("/salud", (_req, res) => res.json({ servicio: "notificaciones-service", estado: "activo" }));
// Documentación OpenAPI de este servicio (el gateway la muestra en /docs).
app.get("/openapi.yaml", (_req, res) => {
  res.type("text/yaml").sendFile(fileURLToPath(new URL("./openapi.yaml", import.meta.url)));
});

// GET /api/notificaciones -> últimos avisos generados
app.get("/api/notificaciones", verificarToken, async (_req, res) => {
  try {
    const avisos = await redis.lRange(LISTA_AVISOS, 0, MAX_AVISOS - 1);
    res.json({ notificaciones: avisos.map((a) => JSON.parse(a)) });
  } catch (error) {
    console.error("[notificaciones] No se pudieron leer los avisos:", error.message);
    res.status(503).json({ error: "No se pudieron consultar las notificaciones." });
  }
});

export default app;
