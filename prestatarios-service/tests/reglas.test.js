// Pruebas unitarias de las reglas puras (copiadas de la v1). No usan base de datos.
import test from "node:test";
import assert from "node:assert/strict";
import { normalizarPrestatario } from "../services/prestatariosReglas.js";

function debeFallar(operacion, status, mensaje) {
  assert.throws(operacion, (error) => {
    assert.equal(error.status, status);
    if (mensaje) assert.match(error.message, mensaje);
    return true;
  });
}

test("RF2 deriva el grupo de préstamo a partir del perfil", () => {
  assert.equal(normalizarPrestatario({
    nombre: "  Luz  ",
    perfil_prestatario: "licenciatura",
    matricula_o_num_trabajador: "  20250001 ",
    vigencia_credencial: "2027-06-30",
    fecha_actualizacion_registro: "2026-09-01",
  }).tipo_prestatario, "prepa_lic_tecnica");

  assert.equal(normalizarPrestatario({
    nombre: "Mario",
    perfil_prestatario: "docente",
    matricula_o_num_trabajador: "T-55",
  }).tipo_prestatario, "posgrado");
});

test("RF2 deja sin matrícula y vigencias a una persona externa", () => {
  const usuario = normalizarPrestatario({ nombre: "Visitante", perfil_prestatario: "externo" });
  assert.equal(usuario.tipo_prestatario, "externo");
  assert.equal(usuario.matricula_o_num_trabajador, null);
  assert.equal(usuario.vigencia_credencial, null);
  assert.equal(usuario.fecha_actualizacion_registro, null);
});

test("RF2 exige identificación interna y valida fechas reales", () => {
  debeFallar(() => normalizarPrestatario({ nombre: "A", perfil_prestatario: "licenciatura" }), 400, /matrícula/);
  debeFallar(() => normalizarPrestatario({
    nombre: "A", perfil_prestatario: "licenciatura", matricula_o_num_trabajador: "123",
    vigencia_credencial: "2026-02-30",
  }), 400, /fecha válida/);
  debeFallar(() => normalizarPrestatario({ nombre: "A", perfil_prestatario: "visitante" }), 400, /perfil/);
});
