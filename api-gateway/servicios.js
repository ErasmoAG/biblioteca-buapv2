// Tabla de enrutamiento: qué prefijo de URL atiende cada microservicio.
// Las direcciones usan los nombres de los contenedores de docker-compose.
export const SERVICIOS = [
  { clave: "auth", nombre: "autenticación", prefijo: "/api/auth", url: process.env.AUTH_URL || "http://auth-service:3001" },
  { clave: "catalogo", nombre: "catálogo", prefijo: "/api/materiales", url: process.env.CATALOGO_URL || "http://catalogo-service:3002" },
  { clave: "prestatarios", nombre: "prestatarios", prefijo: "/api/usuarios", url: process.env.PRESTATARIOS_URL || "http://prestatarios-service:3003" },
  { clave: "prestamos", nombre: "préstamos", prefijo: "/api/prestamos", url: process.env.PRESTAMOS_URL || "http://prestamos-service:3004" },
  { clave: "notificaciones", nombre: "notificaciones", prefijo: "/api/notificaciones", url: process.env.NOTIFICACIONES_URL || "http://notificaciones-service:3005" },
];

// Rutas que no requieren sesión.
export const RUTAS_PUBLICAS = [
  { metodo: "POST", ruta: "/api/auth/login" },
  { metodo: "POST", ruta: "/api/auth/registro" },
  { metodo: "GET", ruta: "/api/auth/registro-disponible" },
];
