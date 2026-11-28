// Pruebas unitarias de la redacción de avisos a partir de eventos.
import test from "node:test";
import assert from "node:assert/strict";
import { redactarAviso } from "../avisos.js";

test("redacta el aviso de un préstamo nuevo con su fecha de vencimiento", () => {
  const aviso = redactarAviso({
    tipo: "prestamo.creado",
    datos: { material: "El principito", prestatario: "Ana", fecha_vencimiento: "2026-12-10T00:00:00.000Z" },
  });
  assert.equal(aviso, 'Préstamo registrado: "El principito" para Ana. Vence el 2026-12-10.');
});

test("distingue devolución a tiempo y devolución con multa", () => {
  assert.match(
    redactarAviso({ tipo: "prestamo.devuelto", datos: { material: "X", prestatario: "Ana", dias_atraso: 0, multa: null } }),
    /a tiempo/
  );
  assert.match(
    redactarAviso({ tipo: "prestamo.devuelto", datos: { material: "X", prestatario: "Ana", dias_atraso: 3, multa: 3.9 } }),
    /3 día\(s\) de atraso\. Multa: \$3\.90 MXN/
  );
});
