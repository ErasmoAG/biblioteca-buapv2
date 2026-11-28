// Pruebas unitarias de las reglas puras (copiadas de la v1). No usan base de datos.
import test from "node:test";
import assert from "node:assert/strict";
import { normalizarRegistroAdministrativo } from "../services/authReglas.js";

function debeFallar(operacion, status, mensaje) {
  assert.throws(operacion, (error) => {
    assert.equal(error.status, status);
    if (mensaje) assert.match(error.message, mensaje);
    return true;
  });
}

test("autenticación normaliza nombre y correo del registro inicial", () => {
  assert.deepEqual(normalizarRegistroAdministrativo({
    nombre: "  Bibliotecaria BUAP  ",
    email: "  BIBLIOTECA@EXAMPLE.COM ",
    password: "Clave-segura-123",
  }), {
    nombre: "Bibliotecaria BUAP",
    email: "biblioteca@example.com",
    password: "Clave-segura-123",
  });
});

test("autenticación rechaza registro inicial con datos inválidos", () => {
  debeFallar(() => normalizarRegistroAdministrativo({
    nombre: " ", email: "biblioteca@example.com", password: "Clave-12345",
  }), 400, /nombre/);
  debeFallar(() => normalizarRegistroAdministrativo({
    nombre: "Biblioteca", email: "no-es-correo", password: "Clave-12345",
  }), 400, /correo/);
  debeFallar(() => normalizarRegistroAdministrativo({
    nombre: "Biblioteca", email: "biblioteca@example.com", password: "corta",
  }), 400, /8 caracteres/);
});
