// CAPA DE DATOS: consultas SQL sobre prestamos_db (tablas prestamos y multas).
// En la v1 se hacía JOIN con usuarios y materiales. Ahora esas tablas viven en
// otras bases, así que se usan las columnas "copia" guardadas en cada préstamo.
// Las validaciones de negocio viven en services/prestamosService.js.
import { pool } from "../db/pool.js";

const COLUMNAS_PRESTAMO = `
  p.id,
  p.id_usuario,
  p.id_material,
  p.fecha_prestamo,
  p.fecha_vencimiento,
  p.renovaciones_usadas,
  p.estado AS estado_registro,
  p.fecha_devolucion,
  CASE
    WHEN p.fecha_devolucion IS NOT NULL OR p.estado = 'devuelto' THEN 'devuelto'
    WHEN p.fecha_vencimiento < CURRENT_DATE THEN 'vencido'
    ELSE 'activo'
  END AS estado,
  CASE
    WHEN p.fecha_devolucion IS NULL AND p.estado <> 'devuelto'
      AND p.fecha_vencimiento < CURRENT_DATE
    THEN (CURRENT_DATE - p.fecha_vencimiento)::int
    ELSE 0
  END AS dias_atraso,
  p.usuario_nombre,
  p.perfil_prestatario,
  p.matricula_o_num_trabajador,
  p.material_tipo,
  p.material_titulo,
  p.material_autor,
  p.material_signatura,
  p.material_marca,
  p.material_modelo,
  COALESCE(multas.adeudo_pendiente, 0)::numeric(12, 2) AS adeudo_pendiente,
  COALESCE(multas.multas_pendientes, 0)::int AS multas_pendientes`;

const DESDE_PRESTAMOS = `
  FROM prestamos p
  LEFT JOIN LATERAL (
    SELECT SUM(mu.monto) FILTER (WHERE mu.pagada = FALSE) AS adeudo_pendiente,
           COUNT(*) FILTER (WHERE mu.pagada = FALSE) AS multas_pendientes
      FROM multas mu WHERE mu.id_prestamo = p.id
  ) multas ON TRUE`;

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

export async function enTransaccion(operacion) {
  const client = await pool.connect();
  let iniciada = false;
  try {
    await client.query("BEGIN");
    iniciada = true;
    const resultado = await operacion(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    if (iniciada) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listarPrestamos({ busqueda, estado, limit, offset }) {
  const filtros = [];
  const valores = [];

  if (busqueda) {
    valores.push(`%${busqueda}%`);
    filtros.push(`(p.usuario_nombre ILIKE $${valores.length}
      OR p.matricula_o_num_trabajador ILIKE $${valores.length}
      OR p.material_titulo ILIKE $${valores.length}
      OR p.material_autor ILIKE $${valores.length}
      OR p.material_signatura ILIKE $${valores.length})`);
  }
  if (estado === "pendientes") {
    filtros.push("p.fecha_devolucion IS NULL AND p.estado <> 'devuelto'");
  } else if (estado === "activos") {
    filtros.push("p.fecha_devolucion IS NULL AND p.estado <> 'devuelto' AND p.fecha_vencimiento >= CURRENT_DATE");
  } else if (estado === "vencidos") {
    filtros.push("p.fecha_devolucion IS NULL AND p.estado <> 'devuelto' AND p.fecha_vencimiento < CURRENT_DATE");
  } else if (estado === "devueltos") {
    filtros.push("(p.fecha_devolucion IS NOT NULL OR p.estado = 'devuelto')");
  }

  const where = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
  const totalResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM prestamos p ${where}`,
    valores
  );
  const pageValues = [...valores, limit, offset];
  const result = await pool.query(
    `SELECT ${COLUMNAS_PRESTAMO} ${DESDE_PRESTAMOS} ${where}
      ORDER BY
        CASE WHEN p.fecha_devolucion IS NULL AND p.estado <> 'devuelto' THEN 0 ELSE 1 END,
        p.fecha_vencimiento ASC,
        p.id DESC
      LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues
  );
  return { prestamos: result.rows, total: totalResult.rows[0].total };
}

const COLUMNAS_MULTA = `
  mu.id, mu.id_prestamo, mu.dias_atraso, mu.monto, mu.pagada,
  p.fecha_prestamo, p.fecha_vencimiento, p.fecha_devolucion,
  p.id_usuario, p.usuario_nombre, p.matricula_o_num_trabajador,
  p.id_material, p.material_tipo, p.material_titulo, p.material_signatura`;

export async function listarMultas({ busqueda, estado, limit, offset }) {
  const filtros = [];
  const valores = [];

  if (busqueda) {
    valores.push(`%${busqueda}%`);
    filtros.push(`(p.usuario_nombre ILIKE $${valores.length}
      OR p.matricula_o_num_trabajador ILIKE $${valores.length}
      OR p.material_titulo ILIKE $${valores.length}
      OR p.material_signatura ILIKE $${valores.length})`);
  }
  if (estado === "pendientes") filtros.push("mu.pagada IS FALSE");
  if (estado === "pagadas") filtros.push("mu.pagada IS TRUE");

  const where = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
  const desde = "FROM multas mu JOIN prestamos p ON p.id = mu.id_prestamo";

  const totalResult = await pool.query(
    `SELECT COUNT(*)::int AS total ${desde} ${where}`,
    valores
  );
  const pageValues = [...valores, limit, offset];
  const result = await pool.query(
    `SELECT ${COLUMNAS_MULTA} ${desde} ${where}
      ORDER BY mu.pagada ASC, p.fecha_devolucion DESC NULLS LAST, mu.id DESC
      LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues
  );
  return { multas: result.rows, total: totalResult.rows[0].total };
}

// Préstamos activos, vencidos y adeudo de varios prestatarios a la vez.
// Lo consumen prestatarios-service (pantalla de usuarios) y las opciones
// del formulario de préstamo.
export async function resumenPorPrestatarios(ids) {
  const result = await pool.query(
    `SELECT p.id_usuario,
            COUNT(*) FILTER (
              WHERE p.fecha_devolucion IS NULL AND p.estado <> 'devuelto'
            )::int AS prestamos_activos,
            COUNT(*) FILTER (
              WHERE p.fecha_devolucion IS NULL AND p.estado <> 'devuelto'
                AND p.fecha_vencimiento < CURRENT_DATE
            )::int AS prestamos_vencidos,
            COALESCE(SUM(mu.monto) FILTER (WHERE mu.pagada = FALSE), 0)::numeric(12, 2) AS adeudo_pendiente,
            COUNT(mu.id) FILTER (WHERE mu.pagada = FALSE)::int AS multas_pendientes
       FROM prestamos p
       LEFT JOIN multas mu ON mu.id_prestamo = p.id
      WHERE p.id_usuario = ANY($1::int[])
      GROUP BY p.id_usuario`,
    [ids]
  );
  return Object.fromEntries(result.rows.map(({ id_usuario, ...resumen }) => [id_usuario, resumen]));
}

export async function obtenerEstadoPrestatario(client, id) {
  const result = await client.query(
    `SELECT COUNT(*) FILTER (
              WHERE fecha_devolucion IS NULL AND estado <> 'devuelto'
            )::int AS prestamos_activos,
            COUNT(*) FILTER (
              WHERE fecha_devolucion IS NULL AND estado <> 'devuelto'
                AND fecha_vencimiento < CURRENT_DATE
            )::int AS prestamos_vencidos,
            CURRENT_DATE::text AS fecha_hoy
       FROM prestamos WHERE id_usuario = $1`,
    [id]
  );
  // En la v1 se sumaban todas las multas (incluso pagadas) como adeudo, lo
  // que bloqueaba para siempre a quien ya había pagado. Aquí solo cuentan
  // las pendientes.
  const multas = await client.query(
    `SELECT COALESCE(SUM(mu.monto) FILTER (WHERE mu.pagada = FALSE), 0)::numeric(12, 2) AS adeudo_pendiente,
            COUNT(*) FILTER (WHERE mu.pagada = FALSE)::int AS multas_pendientes
       FROM multas mu JOIN prestamos p ON p.id = mu.id_prestamo
      WHERE p.id_usuario = $1`,
    [id]
  );
  return { ...result.rows[0], ...multas.rows[0] };
}

export async function bloquearPrestamo(client, id) {
  // fecha_vencimiento como texto (AAAA-MM-DD) para compararla con fecha_hoy.
  const result = await client.query(
    `SELECT id, id_usuario, id_material, fecha_prestamo,
            fecha_vencimiento::text AS fecha_vencimiento,
            renovaciones_usadas, estado, fecha_devolucion
       FROM prestamos WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return result.rows[0] || null;
}

export async function obtenerUsuarioDePrestamo(id) {
  const result = await pool.query("SELECT id_usuario FROM prestamos WHERE id = $1", [id]);
  return result.rows[0] || null;
}

export async function obtenerPrestamoPorId(client, id) {
  const result = await client.query(
    `SELECT ${COLUMNAS_PRESTAMO} ${DESDE_PRESTAMOS} WHERE p.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

// Guarda el préstamo con una copia de los datos del prestatario y del material.
export async function crearPrestamo(usuario, material, dias) {
  const result = await pool.query(
    `INSERT INTO prestamos
       (id_usuario, id_material, fecha_prestamo, fecha_vencimiento,
        renovaciones_usadas, estado, usuario_nombre, perfil_prestatario,
        matricula_o_num_trabajador, material_tipo, material_titulo,
        material_autor, material_signatura, material_marca, material_modelo)
     VALUES ($1, $2, CURRENT_DATE, CURRENT_DATE + $3::int, 0, 'activo',
             $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id`,
    [
      usuario.id, material.id, dias,
      usuario.nombre, usuario.perfil_prestatario, usuario.matricula_o_num_trabajador,
      material.tipo, material.titulo, material.autor, material.signatura,
      material.marca, material.modelo,
    ]
  );
  return obtenerPrestamoPorId(pool, result.rows[0].id);
}

export async function renovarPrestamoEnTransaccion(client, id, diasExtension, maxRenovaciones) {
  const result = await client.query(
    `UPDATE prestamos
        SET fecha_vencimiento = fecha_vencimiento + $2::int,
            renovaciones_usadas = renovaciones_usadas + 1,
            estado = 'activo'
      WHERE id = $1
        AND fecha_devolucion IS NULL
        AND estado <> 'devuelto'
        AND fecha_vencimiento >= CURRENT_DATE
        AND renovaciones_usadas < $3
      RETURNING id`,
    [id, diasExtension, maxRenovaciones]
  );
  if (!result.rows[0]) {
    throw errorHttp(409, "El préstamo cambió o ya no cumple las condiciones para renovarse.");
  }
  return obtenerPrestamoPorId(client, id);
}

// Marca la devolución y, si hubo atraso, genera la multa (misma base,
// misma transacción). La disponibilidad del material la actualiza
// catalogo-service; eso lo coordina la capa de servicios.
export async function devolverPrestamoEnTransaccion(client, id, tarifaDiaria) {
  const actualizado = await client.query(
    `UPDATE prestamos
        SET fecha_devolucion = CURRENT_DATE,
            estado = 'devuelto'
      WHERE id = $1
        AND fecha_devolucion IS NULL
        AND estado <> 'devuelto'
      RETURNING id, GREATEST(CURRENT_DATE - fecha_vencimiento, 0)::int AS dias_atraso`,
    [id]
  );
  const prestamoActualizado = actualizado.rows[0];
  if (!prestamoActualizado) {
    throw errorHttp(409, "El préstamo ya fue devuelto o cambió mientras se procesaba.");
  }

  let multa = null;
  if (prestamoActualizado.dias_atraso > 0) {
    const multaResult = await client.query(
      `INSERT INTO multas (id_prestamo, dias_atraso, monto, pagada)
       VALUES ($1::int, $2::int, ROUND(($2::int)::numeric * $3::numeric, 2), FALSE)
       ON CONFLICT (id_prestamo) DO UPDATE
         SET dias_atraso = EXCLUDED.dias_atraso,
             pagada = CASE
               WHEN multas.monto = EXCLUDED.monto THEN multas.pagada
               ELSE FALSE
             END,
             monto = EXCLUDED.monto
       RETURNING id, id_prestamo, dias_atraso, monto, pagada`,
      [id, prestamoActualizado.dias_atraso, tarifaDiaria]
    );
    multa = multaResult.rows[0];
  }

  const prestamo = await obtenerPrestamoPorId(client, id);
  return {
    prestamo: { ...prestamo, dias_atraso: prestamoActualizado.dias_atraso },
    multa,
  };
}

export async function obtenerMultaBloqueada(client, id) {
  const result = await client.query(
    `SELECT id, id_prestamo, dias_atraso, monto, pagada
       FROM multas WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return result.rows[0] || null;
}

export async function marcarMultaPagadaEnTransaccion(client, id) {
  await client.query(
    "UPDATE multas SET pagada = TRUE WHERE id = $1 AND pagada IS FALSE",
    [id]
  );
  const result = await client.query(
    `SELECT ${COLUMNAS_MULTA}
       FROM multas mu JOIN prestamos p ON p.id = mu.id_prestamo
      WHERE mu.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}
