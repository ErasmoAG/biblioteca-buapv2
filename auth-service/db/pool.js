// Conexión a la base de datos PROPIA de este microservicio.
// Ningún otro servicio usa esta base: si necesitan sus datos, llaman a la API.
import pkg from "pg";

const { Pool } = pkg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false,
});
