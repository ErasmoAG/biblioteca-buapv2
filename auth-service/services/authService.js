// CAPA DE LÓGICA DE NEGOCIO: reglas del inicio y cierre de sesión.
// Redis se usa para dos cosas:
//   - login:fallos:<correo>  contador de intentos fallidos (limita a 5 cada 15 min)
//   - lista_negra:<jti>      tokens cerrados con logout hasta que expiran
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  buscarCuentaPorEmail,
  buscarCuentaPorId,
  crearCuenta,
} from "../data/cuentasData.js";
import { redis } from "../db/redis.js";
import { normalizarRegistroAdministrativo } from "./authReglas.js";

const DURACION_SESION = "8h";
const MAX_INTENTOS_FALLIDOS = 5;
const VENTANA_INTENTOS_SEGUNDOS = 15 * 60;

function errorHttp(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

export async function iniciarSesion(email, password) {
  if (!email || !password) {
    throw errorHttp(400, "Escribe tu correo y tu contraseña.");
  }
  const correo = String(email).trim().toLowerCase();
  const claveIntentos = `login:fallos:${correo}`;

  const fallos = Number(await redis.get(claveIntentos)) || 0;
  if (fallos >= MAX_INTENTOS_FALLIDOS) {
    throw errorHttp(429, "Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.");
  }

  const cuenta = await buscarCuentaPorEmail(correo);
  // Se compara la contraseña escrita contra el hash guardado (nunca contra texto plano).
  const contrasenaCorrecta = cuenta
    ? await bcrypt.compare(String(password), cuenta.password_hash)
    : false;

  // Mismo mensaje si falla el correo o la contraseña, para no revelar qué correos existen.
  if (!contrasenaCorrecta) {
    const total = await redis.incr(claveIntentos);
    if (total === 1) await redis.expire(claveIntentos, VENTANA_INTENTOS_SEGUNDOS);
    throw errorHttp(401, "Correo o contraseña incorrectos.");
  }

  await redis.del(claveIntentos);
  return crearSesion(cuenta);
}

function crearSesion(cuenta) {
  // jti = identificador único del token; permite invalidarlo en el logout.
  const token = jwt.sign(
    { id: cuenta.id, email: cuenta.email, nombre: cuenta.nombre, rol: "bibliotecario" },
    process.env.JWT_SECRET,
    { expiresIn: DURACION_SESION, jwtid: randomUUID() }
  );
  return {
    token,
    usuario: { id: cuenta.id, nombre: cuenta.nombre, email: cuenta.email },
  };
}

export async function cerrarSesion(sesion) {
  const segundosRestantes = sesion.exp - Math.floor(Date.now() / 1000);
  if (sesion.jti && segundosRestantes > 0) {
    // La entrada se borra sola cuando el token habría expirado de todos modos.
    await redis.set(`lista_negra:${sesion.jti}`, "1", {
      expiration: { type: "EX", value: segundosRestantes },
    });
  }
}

export async function obtenerEstadoRegistro() {
  return { disponible: registroAdministrativoHabilitado() };
}

function registroAdministrativoHabilitado() {
  const configuracion = process.env.REGISTRO_BIBLIOTECARIOS_HABILITADO;
  if (configuracion === "true") return true;
  if (configuracion === "false") return false;
  return process.env.NODE_ENV !== "production";
}

export async function registrarBibliotecario(entrada) {
  if (!registroAdministrativoHabilitado()) {
    throw errorHttp(403, "El registro de bibliotecarios está deshabilitado en esta instalación.");
  }

  const { nombre, email, password } = normalizarRegistroAdministrativo(entrada);
  const passwordHash = await bcrypt.hash(password, 10);

  let cuenta;
  try {
    cuenta = await crearCuenta(nombre, email, passwordHash);
  } catch (error) {
    if (error.code === "23505") {
      throw errorHttp(409, "Ya existe una cuenta con ese correo.");
    }
    throw error;
  }

  return crearSesion(cuenta);
}

export function obtenerUsuario(id) {
  return buscarCuentaPorId(id);
}
