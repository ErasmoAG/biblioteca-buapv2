import {
  actualizarMaterial,
  buscarMaterialPorId,
  crearMaterial,
  eliminarMaterial,
  liberarEjemplar,
  listarCategorias,
  listarMateriales,
  listarMaterialesParaPrestamo,
  reservarEjemplar,
} from "../data/materialesData.js";
import {
  normalizarConsultaMateriales,
  normalizarMaterial,
} from "./materialesReglas.js";
import { conCache, invalidarCache, TTL_CATEGORIAS, TTL_LISTADO } from "./cache.js";
export { TIPOS_MATERIAL } from "./materialesReglas.js";

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

function validarId(id) {
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero < 1) {
    throw errorHttp(400, "El identificador del material no es válido.");
  }
  return numero;
}

export async function obtenerMateriales(query) {
  const filtros = normalizarConsultaMateriales(query);
  // La clave de caché depende de todos los filtros y de la página pedida.
  const resultado = await conCache(
    `listado:${JSON.stringify(filtros)}`,
    TTL_LISTADO,
    () => listarMateriales(filtros)
  );

  return { ...resultado, limit: filtros.limit, offset: filtros.offset };
}

export function obtenerCategorias() {
  return conCache("categorias", TTL_CATEGORIAS, listarCategorias);
}

export async function obtenerMaterial(id) {
  const material = await buscarMaterialPorId(validarId(id));
  if (!material) throw errorHttp(404, "No se encontró el material.");
  return material;
}

export async function registrarMaterial(entrada) {
  const material = await crearMaterial(normalizarMaterial(entrada));
  await invalidarCache();
  return material;
}

export async function modificarMaterial(id, entrada) {
  const idValidado = validarId(id);
  const anterior = await buscarMaterialPorId(idValidado);
  if (!anterior) throw errorHttp(404, "No se encontró el material.");
  const material = await actualizarMaterial(idValidado, normalizarMaterial(entrada, anterior));
  await invalidarCache();
  return material;
}

export async function quitarMaterial(id) {
  const resultado = await eliminarMaterial(validarId(id));
  if (resultado === "no_existe") throw errorHttp(404, "No se encontró el material.");
  if (resultado === "prestado") {
    throw errorHttp(409, "No se puede eliminar este material porque tiene ejemplares prestados.");
  }
  await invalidarCache();
}

// ---------- Casos de uso internos (para prestamos-service) ----------

export function obtenerMaterialesPrestables(query) {
  const busqueda = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  return listarMaterialesParaPrestamo(busqueda);
}

export async function apartarEjemplar(id) {
  const idValidado = validarId(id);
  const material = await reservarEjemplar(idValidado);
  if (!material) {
    if (!(await buscarMaterialPorId(idValidado))) throw errorHttp(404, "No se encontró el material.");
    throw errorHttp(409, "El material ya no está disponible para préstamo.");
  }
  await invalidarCache();
  return material;
}

export async function regresarEjemplar(id) {
  const idValidado = validarId(id);
  const resultado = await liberarEjemplar(idValidado);
  if (!resultado) {
    const material = await buscarMaterialPorId(idValidado);
    if (!material) throw errorHttp(404, "No se encontró el material.");
    // Ya estaban todos los ejemplares en la biblioteca: no se suma de más.
    console.warn(`[catalogo] Material ${idValidado} ya tenía todos sus ejemplares disponibles.`);
    return { ejemplares_disponibles: material.ejemplares_disponibles };
  }
  await invalidarCache();
  return resultado;
}
