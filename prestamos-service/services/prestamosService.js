// CAPA DE LÓGICA DE NEGOCIO de préstamos, devoluciones y multas.
// Las reglas BUAP (prestamosReglas.js) son las mismas de la v1. Lo que cambia
// es de dónde salen los datos: el prestatario y el material se piden por
// HTTP a sus microservicios en lugar de leerlos de la misma base.
import { pool } from "../db/pool.js";
import {
  bloquearPrestamo,
  crearPrestamo,
  devolverPrestamoEnTransaccion,
  enTransaccion,
  listarMultas,
  listarPrestamos,
  marcarMultaPagadaEnTransaccion,
  obtenerEstadoPrestatario,
  obtenerMultaBloqueada,
  obtenerUsuarioDePrestamo,
  renovarPrestamoEnTransaccion,
  resumenPorPrestatarios,
} from "../data/prestamosData.js";
import {
  calcularDiasPrestamo,
  calcularMultaEstimada,
  DIAS_POR_RENOVACION,
  MAX_RENOVACIONES,
  TARIFA_DIARIA_MULTA,
  validarLimitePrestamos,
  validarMaterialParaPrestamo,
  validarPrestatario,
  validarRenovacion,
} from "./prestamosReglas.js";
import { catalogo, prestatarios } from "./clientes.js";
import { conCandado } from "./candado.js";
import { publicarEvento } from "./eventos.js";
export {
  DIAS_POR_RENOVACION,
  MAX_PRESTAMOS_ACTIVOS,
  MAX_RENOVACIONES,
  TARIFA_DIARIA_MULTA,
} from "./prestamosReglas.js";

const MAX_LIMIT = 100;

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

function validarId(id, etiqueta) {
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero < 1) {
    throw errorHttp(400, `El identificador de ${etiqueta} no es válido.`);
  }
  return numero;
}

function numeroConsulta(valor, defecto, minimo, maximo = Number.MAX_SAFE_INTEGER) {
  if (valor === undefined) return defecto;
  if (!/^\d+$/.test(String(valor))) return null;
  const numero = Number(valor);
  return numero >= minimo && numero <= maximo ? numero : null;
}

function leerPaginacion(query) {
  const limit = numeroConsulta(query.limit, 10, 1, MAX_LIMIT);
  const offset = numeroConsulta(query.offset, 0, 0);
  if (limit === null || offset === null) {
    throw errorHttp(400, `La paginación debe ser válida (limit de 1 a ${MAX_LIMIT} y offset igual o mayor a 0).`);
  }
  return { limit, offset };
}

const candadoDe = (idUsuario) => `candado:prestatario:${idUsuario}`;

// ---------------- Consultas ----------------

export async function obtenerPrestamos(query) {
  const { limit, offset } = leerPaginacion(query);
  const estados = ["pendientes", "activos", "vencidos", "devueltos"];
  const estado = typeof query.estado === "string" ? query.estado.trim() : "";
  if (estado && !estados.includes(estado)) {
    throw errorHttp(400, "El filtro de estado no es válido.");
  }
  const busqueda = typeof query.search === "string" ? query.search.trim().slice(0, 200) : "";
  const resultado = await listarPrestamos({ busqueda, estado, limit, offset });
  return {
    ...resultado,
    prestamos: resultado.prestamos.map((prestamo) => ({
      ...prestamo,
      multa_estimada: calcularMultaEstimada(prestamo.dias_atraso),
    })),
    limit,
    offset,
  };
}

export async function obtenerMultas(query) {
  const { limit, offset } = leerPaginacion(query);
  const estados = ["pendientes", "pagadas"];
  const estado = typeof query.estado === "string" ? query.estado.trim() : "";
  if (estado && !estados.includes(estado)) {
    throw errorHttp(400, "El filtro de estado de las multas no es válido.");
  }
  const busqueda = typeof query.search === "string" ? query.search.trim().slice(0, 200) : "";
  return { ...(await listarMultas({ busqueda, estado, limit, offset })), limit, offset };
}

// Opciones del formulario: la lista viene de prestatarios-service y se
// completa con los préstamos y adeudos que solo conoce este servicio.
export async function obtenerOpcionesPrestatarios(query) {
  const busqueda = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  const lista = await prestatarios.buscar(busqueda);
  const resumen = lista.length ? await resumenPorPrestatarios(lista.map((p) => p.id)) : {};
  return lista.map((p) => ({
    ...p,
    prestamos_activos: 0,
    prestamos_vencidos: 0,
    adeudo_pendiente: "0.00",
    multas_pendientes: 0,
    ...(resumen[p.id] || {}),
  }));
}

export function obtenerOpcionesMateriales(query) {
  const busqueda = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  return catalogo.buscarPrestables(busqueda);
}

export async function obtenerResumenPrestatarios(entrada) {
  const ids = Array.isArray(entrada?.ids) ? entrada.ids.map(Number) : null;
  if (!ids || ids.length > 200 || ids.some((id) => !Number.isInteger(id) || id < 1)) {
    throw errorHttp(400, "Envía una lista válida de identificadores (máximo 200).");
  }
  return ids.length ? resumenPorPrestatarios(ids) : {};
}

// ---------------- RF3: préstamo (saga) ----------------
//
// 1. Candado en Redis para el prestatario.
// 2. Validar al prestatario (prestatarios-service) y sus préstamos/multas (local).
// 3. Validar el material y descontar un ejemplar (catalogo-service).
// 4. Guardar el préstamo (local).
//    Si el paso 4 falla, se COMPENSA el paso 3 regresando el ejemplar.
// 5. Publicar el evento prestamo.creado.
export async function registrarPrestamo(entrada) {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw errorHttp(400, "Envía el prestatario y el material del préstamo.");
  }
  const idUsuario = validarId(entrada.id_usuario, "prestatario");
  const idMaterial = validarId(entrada.id_material, "material");

  return conCandado(candadoDe(idUsuario), async () => {
    const usuario = await prestatarios.obtener(idUsuario);
    const estado = await obtenerEstadoPrestatario(pool, idUsuario);
    validarPrestatario(usuario, estado);
    validarLimitePrestamos(estado);

    const material = await catalogo.obtenerMaterial(idMaterial);
    validarMaterialParaPrestamo(material);
    const dias = calcularDiasPrestamo(usuario, material);

    const materialReservado = await catalogo.reservarEjemplar(idMaterial);
    let prestamo;
    try {
      prestamo = await crearPrestamo(usuario, materialReservado, dias);
    } catch (error) {
      console.error("[saga] Falló el registro del préstamo; se regresa el ejemplar.");
      await catalogo.liberarEjemplar(idMaterial).catch((e) =>
        console.error(`[saga] No se pudo compensar el material ${idMaterial}:`, e.message)
      );
      throw error;
    }

    await publicarEvento("prestamo.creado", {
      id_prestamo: prestamo.id,
      prestatario: prestamo.usuario_nombre,
      material: prestamo.material_titulo,
      fecha_vencimiento: prestamo.fecha_vencimiento,
    });
    return { ...prestamo, dias_plazo: dias };
  });
}

export async function renovarPrestamo(id) {
  const idPrestamo = validarId(id, "préstamo");
  const primerDato = await obtenerUsuarioDePrestamo(idPrestamo);
  if (!primerDato) throw errorHttp(404, "No se encontró el préstamo.");

  const renovado = await conCandado(candadoDe(primerDato.id_usuario), async () => {
    const usuario = await prestatarios.obtener(primerDato.id_usuario);

    return enTransaccion(async (client) => {
      const estado = await obtenerEstadoPrestatario(client, usuario.id);
      validarPrestatario(usuario, estado);

      const prestamo = await bloquearPrestamo(client, idPrestamo);
      if (!prestamo || prestamo.id_usuario !== usuario.id) {
        throw errorHttp(404, "No se encontró el préstamo.");
      }
      validarRenovacion(prestamo, estado.fecha_hoy);

      const actualizado = await renovarPrestamoEnTransaccion(
        client,
        idPrestamo,
        DIAS_POR_RENOVACION,
        MAX_RENOVACIONES
      );
      return { ...actualizado, dias_extension: DIAS_POR_RENOVACION };
    });
  });

  await publicarEvento("prestamo.renovado", {
    id_prestamo: renovado.id,
    prestatario: renovado.usuario_nombre,
    material: renovado.material_titulo,
    fecha_vencimiento: renovado.fecha_vencimiento,
  });
  return renovado;
}

// ---------------- RF4: devolución y multas ----------------
//
// La devolución y la multa se guardan en una transacción local. Antes de
// confirmarla se pide a catalogo-service que regrese el ejemplar: si el
// catálogo no responde, se hace ROLLBACK y la devolución no queda a medias.
export async function registrarDevolucion(id) {
  const idPrestamo = validarId(id, "préstamo");

  const resultado = await enTransaccion(async (client) => {
    const prestamo = await bloquearPrestamo(client, idPrestamo);
    if (!prestamo) throw errorHttp(404, "No se encontró el préstamo.");
    if (prestamo.fecha_devolucion || prestamo.estado === "devuelto") {
      throw errorHttp(409, "Este préstamo ya fue devuelto.");
    }

    const devolucion = await devolverPrestamoEnTransaccion(client, idPrestamo, TARIFA_DIARIA_MULTA);

    let ejemplaresDisponibles = null;
    try {
      ({ ejemplares_disponibles: ejemplaresDisponibles } = await catalogo.liberarEjemplar(prestamo.id_material));
    } catch (error) {
      // Si el material ya no existe en el catálogo, la devolución sigue siendo válida.
      if (error.status !== 404) throw error;
      console.warn(`[devolucion] El material ${prestamo.id_material} ya no existe en el catálogo.`);
    }
    return { ...devolucion, ejemplares_disponibles: ejemplaresDisponibles };
  });

  await publicarEvento("prestamo.devuelto", {
    id_prestamo: resultado.prestamo.id,
    prestatario: resultado.prestamo.usuario_nombre,
    material: resultado.prestamo.material_titulo,
    dias_atraso: resultado.prestamo.dias_atraso,
    multa: resultado.multa ? Number(resultado.multa.monto) : null,
  });
  return resultado;
}

export async function registrarPagoMulta(id) {
  const idMulta = validarId(id, "multa");

  const resultado = await enTransaccion(async (client) => {
    const multa = await obtenerMultaBloqueada(client, idMulta);
    if (!multa) throw errorHttp(404, "No se encontró la multa.");

    const yaEstabaPagada = multa.pagada === true;
    const multaActualizada = await marcarMultaPagadaEnTransaccion(client, idMulta);
    if (!multaActualizada) throw errorHttp(404, "No se encontró la multa.");

    return { multa: multaActualizada, ya_estaba_pagada: yaEstabaPagada };
  });

  if (!resultado.ya_estaba_pagada) {
    await publicarEvento("multa.pagada", {
      id_multa: resultado.multa.id,
      prestatario: resultado.multa.usuario_nombre,
      monto: Number(resultado.multa.monto),
    });
  }
  return resultado;
}
