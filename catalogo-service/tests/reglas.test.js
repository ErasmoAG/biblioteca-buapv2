// Pruebas unitarias de las reglas puras (copiadas de la v1). No usan base de datos.
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizarConsultaMateriales,
  normalizarMaterial,
} from "../services/materialesReglas.js";
import { construirFiltrosMateriales } from "../data/materialesFiltros.js";

function debeFallar(operacion, status, mensaje) {
  assert.throws(operacion, (error) => {
    assert.equal(error.status, status);
    if (mensaje) assert.match(error.message, mensaje);
    return true;
  });
}

test("RF1 normaliza un libro y sus campos opcionales", () => {
  const material = normalizarMaterial({
    tipo: "libro",
    titulo: "  Arquitectura de software  ",
    autor: "  Pressman ",
    categoria: " Tecnología ",
    signatura: " QA76.9",
    editorial: "Pearson",
    anio: "2024",
    isbn_issn: "9780133943030",
    ejemplares_totales: "3",
  });

  assert.equal(material.titulo, "Arquitectura de software");
  assert.equal(material.autor, "Pressman");
  assert.equal(material.anio, 2024);
  assert.equal(material.ejemplares_totales, 3);
  assert.equal(material.ejemplares_disponibles, 3);
  assert.equal(material.solo_consulta, false);
  assert.equal(material.marca, null);
});

test("RF1 exige los campos bibliográficos de una tesis y fuerza consulta en sala", () => {
  const entrada = {
    tipo: "tesis",
    titulo: "Tesis BUAP",
    autor: "Ana Pérez",
    categoria: "Computación",
    signatura: "T-001",
    anio: 2023,
    grado_academico: "maestria",
    ejemplares_totales: 1,
    solo_consulta: false,
  };

  const material = normalizarMaterial(entrada);
  assert.equal(material.solo_consulta, true);
  assert.equal(material.grado_academico, "maestria");
  debeFallar(() => normalizarMaterial({ ...entrada, signatura: "", anio: null }), 400, /signatura|anio/);
});

test("RF1 permite CD sin autor y limpia campos que no aplican", () => {
  const material = normalizarMaterial({
    tipo: "cd",
    titulo: "Disco de audio",
    ejemplares_totales: 2,
    marca: "Campo que no aplica",
    grado_academico: "doctorado",
  });

  assert.equal(material.autor, null);
  assert.equal(material.marca, null);
  assert.equal(material.grado_academico, null);
  assert.equal(material.ejemplares_disponibles, 2);
});

test("RF1 fuerza un ejemplar para equipo y exige marca, modelo y número de serie", () => {
  const equipo = normalizarMaterial({
    tipo: "ipad",
    titulo: "iPad biblioteca",
    marca: "Apple",
    modelo: "Air",
    numero_serie: "SN-001",
    ejemplares_totales: 9,
    dias_prestamo: "4",
  });

  assert.equal(equipo.ejemplares_totales, 1);
  assert.equal(equipo.ejemplares_disponibles, 1);
  assert.equal(equipo.dias_prestamo, 4);
  debeFallar(() => normalizarMaterial({ tipo: "equipo_computo", titulo: "PC" }), 400, /marca/);
});

test("RF1 rechaza tipo y grado académico fuera de catálogo", () => {
  debeFallar(() => normalizarMaterial({ tipo: "libre", titulo: "X" }), 400, /tipo/);
  debeFallar(() => normalizarMaterial({
    tipo: "tesis", titulo: "X", autor: "A", categoria: "C", signatura: "S",
    anio: 2020, grado_academico: "especialidad", ejemplares_totales: 1,
  }), 400, /grado académico/);
});

test("RF5 acumula búsqueda y filtros de catálogo con parámetros seguros", () => {
  const filtros = normalizarConsultaMateriales({
    search: "  algoritmos  ",
    tipo: "libro",
    categoria: "Computación",
    disponibilidad: "disponibles",
    solo_consulta: "false",
    limit: "20",
    offset: "40",
  });
  const consulta = construirFiltrosMateriales(filtros);

  assert.deepEqual(filtros, {
    busqueda: "algoritmos",
    tipo: "libro",
    categoria: "Computación",
    disponibilidad: "disponibles",
    soloConsulta: false,
    limit: 20,
    offset: 40,
  });
  assert.match(consulta.where, /titulo ILIKE \$1/);
  assert.match(consulta.where, /signatura ILIKE \$1/);
  assert.match(consulta.where, /tipo = \$2/);
  assert.match(consulta.where, /categoria = \$3/);
  assert.match(consulta.where, /ejemplares_disponibles > 0/);
  assert.match(consulta.where, /solo_consulta = \$4/);
  assert.deepEqual(consulta.valores, ["%algoritmos%", "libro", "Computación", false]);
});

test("RF5 rechaza filtros y paginación fuera de catálogo", () => {
  debeFallar(() => normalizarConsultaMateriales({ tipo: "otro" }), 400, /tipo/);
  debeFallar(() => normalizarConsultaMateriales({ disponibilidad: "reservado" }), 400, /disponibilidad/);
  debeFallar(() => normalizarConsultaMateriales({ solo_consulta: "sí" }), 400, /modalidad/);
  debeFallar(() => normalizarConsultaMateriales({ limit: "0" }), 400, /paginación/);
});
