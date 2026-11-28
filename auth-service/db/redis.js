// Conexión a Redis compartida por todo el servicio.
import { createClient } from "redis";

export const redis = createClient({ url: process.env.REDIS_URL || "redis://redis:6379" });
redis.on("error", (error) => console.error("[redis]", error.message));

await redis.connect();
