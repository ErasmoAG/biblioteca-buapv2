// Consultas SQL del catálogo de materiales.
import { pool } from "../db/pool.js";
import { construirFiltrosMateriales } from "./materialesFiltros.js";

const COLUMNAS = `id, tipo, titulo, autor, categoria, signatura, editorial, anio,
                  isbn_issn, grado_academico, marca, modelo, numero_serie,
                  dias_prestamo, ejemplares_totales, ejemplares_disponibles,
                  solo_consulta`;

export async function listarMateriales({ busqueda, tipo, categoria, disponibilidad, soloConsulta, limit, offset }) {
  const { where, valores } = construirFiltrosMateriales({
    busqueda, tipo, categoria, disponibilidad, soloConsulta,
  });
  const totalResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM materiales ${where}`,
    valores
  );
  const pageValues = [...valores, limit, offset];
  const result = await pool.query(
    `SELECT ${COLUMNAS} FROM materiales ${where}
     ORDER BY titulo ASC, id ASC
     LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues
  );

  return { materiales: result.rows, total: totalResult.rows[0].total };
}

export async function listarCategorias() {
  const result = await pool.query(
    `SELECT DISTINCT categoria FROM materiales
      WHERE categoria IS NOT NULL AND BTRIM(categoria) <> ''
      ORDER BY categoria ASC`
  );
  return result.rows.map((row) => row.categoria);
}

export async function buscarMaterialPorId(id) {
  const result = await pool.query(`SELECT ${COLUMNAS} FROM materiales WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

export async function crearMaterial(material) {
  const result = await pool.query(
    `INSERT INTO materiales
       (tipo, titulo, autor, categoria, signatura, editorial, anio, isbn_issn,
        grado_academico, marca, modelo, numero_serie, dias_prestamo,
        ejemplares_totales, ejemplares_disponibles, solo_consulta)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING ${COLUMNAS}`,
    [
      material.tipo,
      material.titulo,
      material.autor,
      material.categoria,
      material.signatura,
      material.editorial,
      material.anio,
      material.isbn_issn,
      material.grado_academico,
      material.marca,
      material.modelo,
      material.numero_serie,
      material.dias_prestamo,
      material.ejemplares_totales,
      material.ejemplares_disponibles,
      material.solo_consulta,
    ]
  );
  return result.rows[0];
}

export async function actualizarMaterial(id, material) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const actualResult = await client.query(
      `SELECT id, tipo, solo_consulta, ejemplares_totales, ejemplares_disponibles
         FROM materiales WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const actual = actualResult.rows[0];
    if (!actual) {
      await client.query("COMMIT");
      return null;
    }

    // En la v1 aquí se contaban filas de la tabla prestamos. Esa tabla ahora
    // vive en otra base (prestamos-service), así que los ejemplares prestados
    // se deducen del propio inventario: totales - disponibles.
    const prestamosActivos = actual.ejemplares_totales - actual.ejemplares_disponibles;
    if (prestamosActivos > 0 && actual.tipo !== material.tipo) {
      const error = new Error("No puedes cambiar el tipo mientras el material tenga préstamos activos.");
      error.status = 409;
      throw error;
    }
    if (prestamosActivos > 0 && !actual.solo_consulta && material.solo_consulta) {
      const error = new Error("No puedes marcar como solo consulta un material con préstamos activos.");
      error.status = 409;
      throw error;
    }
    if (material.ejemplares_totales < prestamosActivos) {
      const error = new Error("El total no puede ser menor que los ejemplares actualmente prestados.");
      error.status = 400;
      throw error;
    }

    const disponibles = material.ejemplares_totales - prestamosActivos;
    const result = await client.query(
      `UPDATE materiales
          SET tipo = $1, titulo = $2, autor = $3, categoria = $4,
              signatura = $5, editorial = $6, anio = $7, isbn_issn = $8,
              grado_academico = $9, marca = $10, modelo = $11, numero_serie = $12,
              dias_prestamo = $13, ejemplares_totales = $14,
              ejemplares_disponibles = $15, solo_consulta = $16
        WHERE id = $17
        RETURNING ${COLUMNAS}`,
      [
        material.tipo,
        material.titulo,
        material.autor,
        material.categoria,
        material.signatura,
        material.editorial,
        material.anio,
        material.isbn_issn,
        material.grado_academico,
        material.marca,
        material.modelo,
        material.numero_serie,
        material.dias_prestamo,
        material.ejemplares_totales,
        disponibles,
        material.solo_consulta,
        id,
      ]
    );
    await client.query("COMMIT");
    return result.rows[0] || null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Devuelve "eliminado", "no_existe" o "prestado". Sin llave foránea hacia
// prestamos, la regla se valida aquí: no se borra un material con
// ejemplares fuera de la biblioteca. El historial de préstamos conserva su
// propia copia del título, así que borrar no rompe los listados.
export async function eliminarMaterial(id) {
  const result = await pool.query(
    `DELETE FROM materiales
      WHERE id = $1 AND ejemplares_disponibles = ejemplares_totales
      RETURNING id`,
    [id]
  );
  if (result.rowCount > 0) return "eliminado";
  const existe = await pool.query("SELECT 1 FROM materiales WHERE id = $1", [id]);
  return existe.rowCount > 0 ? "prestado" : "no_existe";
}

// ---------- Operaciones internas (las usa prestamos-service) ----------

export async function listarMaterialesParaPrestamo(busqueda) {
  const patron = `%${busqueda}%`;
  const result = await pool.query(
    `SELECT id, tipo, titulo, autor, categoria, signatura, marca, modelo,
            dias_prestamo, ejemplares_totales, ejemplares_disponibles, solo_consulta
       FROM materiales
      WHERE ejemplares_disponibles > 0
        AND solo_consulta IS FALSE
        AND ($1 = '%%' OR titulo ILIKE $1 OR autor ILIKE $1 OR signatura ILIKE $1
             OR marca ILIKE $1 OR modelo ILIKE $1)
      ORDER BY titulo ASC, id ASC
      LIMIT 20`,
    [patron]
  );
  return result.rows;
}

// Descuenta un ejemplar de forma atómica: el WHERE garantiza que dos
// préstamos simultáneos no puedan llevarse el último ejemplar.
export async function reservarEjemplar(id) {
  const result = await pool.query(
    `UPDATE materiales
        SET ejemplares_disponibles = ejemplares_disponibles - 1
      WHERE id = $1 AND ejemplares_disponibles > 0 AND solo_consulta IS FALSE
      RETURNING ${COLUMNAS}`,
    [id]
  );
  return result.rows[0] || null;
}

// Regresa un ejemplar (devolución o compensación de un préstamo fallido).
export async function liberarEjemplar(id) {
  const result = await pool.query(
    `UPDATE materiales
        SET ejemplares_disponibles = ejemplares_disponibles + 1
      WHERE id = $1 AND ejemplares_disponibles < ejemplares_totales
      RETURNING ejemplares_disponibles`,
    [id]
  );
  return result.rows[0] || null;
}
