// CAPA DE DATOS: solo consultas SQL sobre prestatarios_db.
// En la v1 este archivo hacía JOIN con prestamos y multas para mostrar los
// préstamos activos y el adeudo. Esas tablas ahora son de prestamos-service,
// así que la capa de servicios le pide ese resumen por HTTP.
import { pool } from "../db/pool.js";

const COLUMNAS_PRESTATARIO = `
  p.id,
  p.nombre,
  'prestatario' AS rol,
  p.tipo_prestatario,
  p.perfil_prestatario,
  p.matricula_o_num_trabajador,
  p.vigencia_credencial,
  p.fecha_actualizacion_registro,
  p.fecha_registro`;

// Regla BUAP: el registro debe actualizarse cada periodo escolar
// (desde el 1 de agosto en otoño o desde el 1 de enero en primavera).
const COLUMNAS_ELEGIBILIDAD = `
  CASE WHEN p.vigencia_credencial >= CURRENT_DATE THEN TRUE ELSE FALSE END AS credencial_vigente,
  CASE
    WHEN p.fecha_actualizacion_registro IS NULL THEN FALSE
    WHEN EXTRACT(MONTH FROM CURRENT_DATE) >= 8
      THEN p.fecha_actualizacion_registro >= make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int, 8, 1)
           AND p.fecha_actualizacion_registro <= CURRENT_DATE
    ELSE p.fecha_actualizacion_registro >= make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int, 1, 1)
         AND p.fecha_actualizacion_registro <= CURRENT_DATE
  END AS registro_vigente`;

function construirFiltros({ busqueda, tipo, perfil, vigencia }) {
  const filtros = [];
  const valores = [];

  if (busqueda) {
    valores.push(`%${busqueda}%`);
    filtros.push(`(p.nombre ILIKE $${valores.length}
      OR p.matricula_o_num_trabajador ILIKE $${valores.length})`);
  }
  if (tipo) {
    valores.push(tipo);
    filtros.push(`p.tipo_prestatario = $${valores.length}`);
  }
  if (perfil) {
    valores.push(perfil);
    filtros.push(`p.perfil_prestatario = $${valores.length}`);
  }
  if (vigencia === "vigente") {
    filtros.push("p.perfil_prestatario IS DISTINCT FROM 'externo' AND p.vigencia_credencial > CURRENT_DATE + 30");
  } else if (vigencia === "por_vencer") {
    filtros.push(`p.perfil_prestatario IS DISTINCT FROM 'externo'
      AND p.vigencia_credencial BETWEEN CURRENT_DATE AND CURRENT_DATE + 30`);
  } else if (vigencia === "vencida") {
    filtros.push("p.perfil_prestatario IS DISTINCT FROM 'externo' AND p.vigencia_credencial < CURRENT_DATE");
  } else if (vigencia === "sin_vigencia") {
    filtros.push("p.perfil_prestatario IS DISTINCT FROM 'externo' AND p.vigencia_credencial IS NULL");
  }

  return { where: filtros.length ? `WHERE ${filtros.join(" AND ")}` : "", valores };
}

export async function listarPrestatarios({ busqueda, tipo, perfil, vigencia, limit, offset }) {
  const { where, valores } = construirFiltros({ busqueda, tipo, perfil, vigencia });
  const totalResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM prestatarios p ${where}`,
    valores
  );
  const pageValues = [...valores, limit, offset];
  const result = await pool.query(
    `SELECT ${COLUMNAS_PRESTATARIO}
       FROM prestatarios p
       ${where}
      ORDER BY p.nombre ASC, p.id ASC
      LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues
  );
  return { usuarios: result.rows, total: totalResult.rows[0].total };
}

export async function obtenerResumenPrestatarios() {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE perfil_prestatario IS DISTINCT FROM 'externo')::int AS internos,
            COUNT(*) FILTER (WHERE perfil_prestatario = 'externo')::int AS externos,
            COUNT(*) FILTER (
              WHERE perfil_prestatario IS DISTINCT FROM 'externo'
                AND (vigencia_credencial IS NULL OR vigencia_credencial < CURRENT_DATE)
            )::int AS credenciales_no_vigentes,
            COUNT(*) FILTER (
              WHERE perfil_prestatario IS DISTINCT FROM 'externo'
                AND vigencia_credencial BETWEEN CURRENT_DATE AND CURRENT_DATE + 30
            )::int AS credenciales_por_vencer
       FROM prestatarios`
  );
  return result.rows[0];
}

export async function buscarPrestatarioPorId(id) {
  const result = await pool.query(
    `SELECT ${COLUMNAS_PRESTATARIO} FROM prestatarios p WHERE p.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

export async function existeIdentificadorPrestatario(identificador, excluirId = null) {
  const result = await pool.query(
    `SELECT 1
       FROM prestatarios
      WHERE perfil_prestatario IS DISTINCT FROM 'externo'
        AND matricula_o_num_trabajador IS NOT NULL
        AND LOWER(BTRIM(matricula_o_num_trabajador)) = LOWER(BTRIM($1))
        AND ($2::int IS NULL OR id <> $2)
      LIMIT 1`,
    [identificador, excluirId]
  );
  return result.rowCount > 0;
}

export async function crearPrestatario(usuario) {
  const result = await pool.query(
    `INSERT INTO prestatarios
       (nombre, tipo_prestatario, perfil_prestatario, matricula_o_num_trabajador,
        vigencia_credencial, fecha_actualizacion_registro)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      usuario.nombre,
      usuario.tipo_prestatario,
      usuario.perfil_prestatario,
      usuario.matricula_o_num_trabajador,
      usuario.vigencia_credencial,
      usuario.fecha_actualizacion_registro,
    ]
  );
  return buscarPrestatarioPorId(result.rows[0].id);
}

export async function actualizarPrestatario(id, usuario) {
  const result = await pool.query(
    `UPDATE prestatarios
        SET nombre = $1,
            tipo_prestatario = $2,
            perfil_prestatario = $3,
            matricula_o_num_trabajador = $4,
            vigencia_credencial = $5,
            fecha_actualizacion_registro = $6
      WHERE id = $7
      RETURNING id`,
    [
      usuario.nombre,
      usuario.tipo_prestatario,
      usuario.perfil_prestatario,
      usuario.matricula_o_num_trabajador,
      usuario.vigencia_credencial,
      usuario.fecha_actualizacion_registro,
      id,
    ]
  );
  if (!result.rows[0]) return null;
  return buscarPrestatarioPorId(result.rows[0].id);
}

export async function eliminarPrestatario(id) {
  const result = await pool.query("DELETE FROM prestatarios WHERE id = $1 RETURNING id", [id]);
  return result.rowCount > 0;
}

// ---------- Consultas internas (las usa prestamos-service) ----------

export async function buscarPrestatarioParaPrestamo(id) {
  const result = await pool.query(
    `SELECT ${COLUMNAS_PRESTATARIO}, ${COLUMNAS_ELEGIBILIDAD}
       FROM prestatarios p WHERE p.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

export async function listarPrestatariosParaPrestamo(busqueda) {
  const patron = `%${busqueda}%`;
  const result = await pool.query(
    `SELECT ${COLUMNAS_PRESTATARIO}, ${COLUMNAS_ELEGIBILIDAD}
       FROM prestatarios p
      WHERE ($1 = '%%' OR p.nombre ILIKE $1 OR p.matricula_o_num_trabajador ILIKE $1)
      ORDER BY p.nombre ASC
      LIMIT 20`,
    [patron]
  );
  return result.rows;
}
