// CAPA DE DATOS: solo consultas SQL sobre auth_db.cuentas.
import { pool } from "../db/pool.js";

export async function buscarCuentaPorEmail(email) {
  const resultado = await pool.query(
    "SELECT id, nombre, email, password_hash FROM cuentas WHERE email = $1",
    [email]
  );
  return resultado.rows[0] || null;
}

export async function buscarCuentaPorId(id) {
  const resultado = await pool.query(
    "SELECT id, nombre, email FROM cuentas WHERE id = $1",
    [id]
  );
  return resultado.rows[0] || null;
}

export async function crearCuenta(nombre, email, passwordHash) {
  const resultado = await pool.query(
    `INSERT INTO cuentas (nombre, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, nombre, email`,
    [nombre, email, passwordHash]
  );
  return resultado.rows[0];
}
