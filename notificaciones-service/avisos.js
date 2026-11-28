// Convierte un evento en el texto del aviso. Función pura (fácil de probar).
function fecha(valor) {
  return valor ? String(valor).slice(0, 10) : "sin fecha";
}

function pesos(valor) {
  return `$${Number(valor).toFixed(2)} MXN`;
}

export function redactarAviso({ tipo, datos = {} }) {
  switch (tipo) {
    case "prestamo.creado":
      return `Préstamo registrado: "${datos.material}" para ${datos.prestatario}. Vence el ${fecha(datos.fecha_vencimiento)}.`;
    case "prestamo.renovado":
      return `Préstamo renovado: "${datos.material}" de ${datos.prestatario}. Nuevo vencimiento: ${fecha(datos.fecha_vencimiento)}.`;
    case "prestamo.devuelto":
      return datos.multa
        ? `Devolución con atraso: ${datos.prestatario} devolvió "${datos.material}" con ${datos.dias_atraso} día(s) de atraso. Multa: ${pesos(datos.multa)}.`
        : `Devolución a tiempo: ${datos.prestatario} devolvió "${datos.material}".`;
    case "multa.pagada":
      return `Multa pagada: ${datos.prestatario} pagó ${pesos(datos.monto)}.`;
    default:
      return `Evento ${tipo} recibido.`;
  }
}
