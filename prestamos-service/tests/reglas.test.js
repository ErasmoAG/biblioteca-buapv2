// Pruebas unitarias de las reglas puras (copiadas de la v1). No usan base de datos.
import test from "node:test";
import assert from "node:assert/strict";
import {
  calcularDiasPrestamo,
  calcularMultaEstimada,
  validarLimitePrestamos,
  validarMaterialParaPrestamo,
  validarPrestatario,
  validarRenovacion,
} from "../services/prestamosReglas.js";

function debeFallar(operacion, status, mensaje) {
  assert.throws(operacion, (error) => {
    assert.equal(error.status, status);
    if (mensaje) assert.match(error.message, mensaje);
    return true;
  });
}

const usuarioElegible = {
  perfil_prestatario: "licenciatura",
  tipo_prestatario: "prepa_lic_tecnica",
  credencial_vigente: true,
  registro_vigente: true,
};
const estadoElegible = {
  prestamos_activos: 0,
  prestamos_vencidos: 0,
  multas_pendientes: 0,
  adeudo_pendiente: 0,
};

test("RF3 permite préstamo solo a prestatario interno elegible", () => {
  assert.doesNotThrow(() => validarPrestatario(usuarioElegible, estadoElegible));
  debeFallar(() => validarPrestatario({ ...usuarioElegible, perfil_prestatario: "externo" }, estadoElegible), 403, /externos/);
  debeFallar(() => validarPrestatario({ ...usuarioElegible, credencial_vigente: false }, estadoElegible), 409, /credencial/);
  debeFallar(() => validarPrestatario(usuarioElegible, { ...estadoElegible, prestamos_vencidos: 1 }), 409, /vencidos/);
  debeFallar(() => validarPrestatario(usuarioElegible, { ...estadoElegible, multas_pendientes: 1 }), 409, /multas/);
  debeFallar(() => validarPrestatario({ ...usuarioElegible, registro_vigente: false }, estadoElegible), 409, /registro/);
});

test("RF3 aplica límite de 15 préstamos activos por prestatario", () => {
  assert.doesNotThrow(() => validarLimitePrestamos({ prestamos_activos: 14 }));
  debeFallar(() => validarLimitePrestamos({ prestamos_activos: 15 }), 409, /15 préstamos activos/);
});

test("RF3 bloquea materiales de consulta y materiales sin disponibilidad", () => {
  assert.doesNotThrow(() => validarMaterialParaPrestamo({ solo_consulta: false, ejemplares_disponibles: 1 }));
  debeFallar(() => validarMaterialParaPrestamo({ solo_consulta: true, ejemplares_disponibles: 1 }), 409, /consulta en sala/);
  debeFallar(() => validarMaterialParaPrestamo({ solo_consulta: false, ejemplares_disponibles: 0 }), 409, /disponibles/);
});

test("RF3 calcula plazos por grupo y usa el plazo configurado para equipos", () => {
  assert.equal(calcularDiasPrestamo({ tipo_prestatario: "prepa_lic_tecnica" }, { tipo: "libro" }), 15);
  assert.equal(calcularDiasPrestamo({ tipo_prestatario: "posgrado" }, { tipo: "dvd" }), 20);
  assert.equal(calcularDiasPrestamo({ tipo_prestatario: "investigador_instituto" }, { tipo: "cd" }), 28);
  assert.equal(calcularDiasPrestamo({ tipo_prestatario: "posgrado" }, { tipo: "ipad", dias_prestamo: 3 }), 3);
  debeFallar(() => calcularDiasPrestamo(usuarioElegible, { tipo: "ipad", dias_prestamo: null }), 409, /plazo/);
});

test("RF3 permite renovar hasta dos veces antes del vencimiento", () => {
  const prestamo = {
    fecha_devolucion: null,
    fecha_vencimiento: "2026-10-17",
    renovaciones_usadas: 1,
    estado: "activo",
  };

  assert.doesNotThrow(() => validarRenovacion(prestamo, "2026-10-17"));
  debeFallar(() => validarRenovacion({ ...prestamo, fecha_vencimiento: "2026-10-16" }, "2026-10-17"), 409, /vencido/);
  debeFallar(() => validarRenovacion({ ...prestamo, renovaciones_usadas: 2 }, "2026-10-17"), 409, /máximo/);
  debeFallar(() => validarRenovacion({ ...prestamo, fecha_devolucion: "2026-10-17", estado: "devuelto" }, "2026-10-17"), 409, /devuelto/);
});

test("RF4 calcula la multa estimada a $1.30 por día con dos decimales", () => {
  assert.equal(calcularMultaEstimada(0), 0);
  assert.equal(calcularMultaEstimada(1), 1.3);
  assert.equal(calcularMultaEstimada(3), 3.9);
});
