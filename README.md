# Sistema de Gestión de Biblioteca BUAP — v2 (microservicios)

Segunda versión del proyecto final de Arquitectura de Software. La v1
(`../biblioteca-BUAP`) era una **arquitectura en capas** con un solo servidor
Express y una sola base de datos. Esta versión divide el mismo sistema en
**microservicios**, cada uno con su propia base de datos, y agrega **Redis**,
un **API Gateway** y **Docker**.

Las funciones para el usuario son las mismas que en la v1 (RF1 a RF5) y el
cliente React casi no cambió.

## Arquitectura

```mermaid
flowchart TB
    UI[Cliente React :5173] -->|HTTP + JWT| GW[API Gateway :3000]

    GW --> AUTH[auth-service]
    GW --> CAT[catalogo-service]
    GW --> PRE[prestatarios-service]
    GW --> PRES[prestamos-service]
    GW --> NOT[notificaciones-service]

    PRES -. /internal .-> CAT
    PRES -. /internal .-> PRE
    PRE  -. /internal .-> PRES

    AUTH --> DB1[(auth_db)]
    CAT --> DB2[(catalogo_db)]
    PRE --> DB3[(prestatarios_db)]
    PRES --> DB4[(prestamos_db)]

    PRES -- publica eventos --> R[(Redis)]
    R -- pub/sub --> NOT
    GW -. lista negra .-> R
    AUTH -. intentos / lista negra .-> R
    CAT -. caché .-> R
```

| Servicio | Puerto | Responsabilidad | Base de datos | Uso de Redis |
|---|---|---|---|---|
| **api-gateway** | 3000 (expuesto) | Única entrada. Valida el JWT y enruta cada `/api/...` al servicio que corresponde. | — | Revisa la lista negra de tokens |
| **auth-service** | 3001 | Cuentas de bibliotecarios: login, registro, `/me`, logout. | `auth_db` | Lista negra en logout; bloquea tras 5 intentos fallidos (15 min) |
| **catalogo-service** | 3002 | RF1 alta, edición y baja de materiales; RF5 búsqueda con filtros. | `catalogo_db` | Caché *cache-aside* de búsquedas y categorías |
| **prestatarios-service** | 3003 | RF2 registro de prestatarios y perfiles BUAP. | `prestatarios_db` | — |
| **prestamos-service** | 3004 | RF3 préstamos y renovaciones; RF4 devoluciones y multas. | `prestamos_db` | Candado `SET NX`; publica eventos |
| **notificaciones-service** | 3005 | Escucha los eventos y genera avisos (log y lista de recientes). | — | Suscriptor pub/sub |
| **postgres** | 5432 (expuesto) | Una instancia con 4 bases separadas. | — | — |
| **redis** | 6379 (expuesto) | Caché, sesiones, candados y eventos. | — | — |
| **cliente** | 5173 (expuesto) | Interfaz React. | — | — |

### Cada servicio sigue organizado en capas

La arquitectura en capas de la v1 no desaparece: ahora vive **dentro de cada
microservicio**.

```text
catalogo-service/
├── routes/         # rutas HTTP públicas (/api/...) e internas (/internal/...)
├── controllers/    # traducen HTTP <-> casos de uso y errores
├── services/       # reglas de negocio (los *Reglas.js son los de la v1)
├── data/           # consultas SQL
├── db/             # conexión a SU base de datos y a Redis
├── middleware/     # JWT y clave interna
├── tests/          # pruebas unitarias de las reglas
├── openapi.yaml    # documentación OpenAPI del servicio
├── app.js / index.js
└── Dockerfile
```

## Decisiones de diseño

### 1. Una base de datos por servicio (*database per service*)
Un solo contenedor de PostgreSQL con **4 bases y un usuario por base**. Cada
usuario solo puede conectarse a su base (`db/01_bases_y_usuarios.sql`), así
que un servicio **no puede** leer las tablas de otro: tiene que pedirle los
datos por su API.

En la v1 la tabla `usuarios` mezclaba bibliotecarios y prestatarios. Ahora
los bibliotecarios están en `auth_db.cuentas` y los prestatarios en
`prestatarios_db.prestatarios`.

### 2. Sin llaves foráneas entre servicios
`prestamos.id_usuario` e `id_material` ya no son llaves foráneas. Para que los
datos sigan siendo correctos:
- Al prestar, prestamos-service **confirma** con los otros servicios que el
  prestatario y el material existen.
- No se puede borrar un material con ejemplares prestados ni un prestatario
  con préstamos activos o multas pendientes. Antes lo impedía la llave foránea;
  ahora lo valida cada servicio.
- Cada préstamo guarda una **copia** del nombre del prestatario y del título
  del material. Así los listados no necesitan JOIN entre bases y el historial
  se conserva aunque el material se borre después.

### 3. Préstamo como saga con compensación
En la v1, el préstamo era una sola transacción SQL. Ahora toca dos bases:

1. Se toma un **candado en Redis** para el prestatario (`SET NX PX`). Esto
   reemplaza al `SELECT ... FOR UPDATE` y evita que dos préstamos simultáneos
   superen el límite de 15.
2. Se valida al prestatario (prestatarios-service) y sus préstamos y multas
   (base local).
3. catalogo-service **descuenta un ejemplar** con un `UPDATE` atómico.
4. Se guarda el préstamo. Si este paso falla, se **compensa** el paso 3
   regresando el ejemplar.
5. Se publica el evento `prestamo.creado`.

En la **devolución**, el préstamo y la multa se guardan en una transacción
local. Antes de confirmarla se pide al catálogo que regrese el ejemplar; si el
catálogo no responde, se hace `ROLLBACK`.

### 4. Comunicación entre servicios
- **Síncrona (HTTP):** rutas `/internal/...` protegidas con la cabecera
  `x-clave-interna`. El gateway **no** las expone, así que desde el navegador
  no se pueden llamar.
- **Asíncrona (Redis pub/sub):** prestamos-service publica en el canal
  `biblioteca:eventos` (`prestamo.creado`, `prestamo.renovado`,
  `prestamo.devuelto` y `multa.pagada`). notificaciones-service los escucha.
  prestamos-service no sabe quién escucha.

### 5. Seguridad con JWT
- El gateway valida el token **antes** de enrutar y revisa la lista negra en
  Redis. Cada servicio vuelve a validar el JWT (defensa en profundidad).
- El token incluye `id`, `email`, `nombre`, `rol` y un `jti` único. Al cerrar
  sesión, el `jti` se guarda en Redis hasta que el token expira (8 h).
- 5 intentos de login fallidos bloquean ese correo 15 minutos.

### 6. Caché *cache-aside* en el catálogo
Las búsquedas (60 s) y las categorías (5 min) se guardan en Redis. Las claves
incluyen un número de versión (`catalogo:version`). Cualquier alta, edición,
baja, préstamo o devolución incrementa la versión, lo que invalida toda la
caché sin tener que buscar clave por clave. Si Redis falla, el catálogo sigue
funcionando directamente contra la base. En el log de `catalogo-service` se ve
`[cache] HIT` / `[cache] MISS`.

## Requisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (con WSL2 en Windows).
- Nada más: Node, PostgreSQL y Redis corren dentro de los contenedores.

## Cómo ejecutarlo

Desde esta carpeta:

```powershell
docker compose up --build
```

La primera vez tarda unos minutos (descarga imágenes e instala dependencias).
Cuando termine, abre **http://localhost:5173**.

**Cuenta de demostración** (solo para uso local, definida en `db/02_auth.sql`):
- Correo: `admin@biblioteca.buap.mx`
- Contraseña: `Biblioteca2026`

También puedes crear otra cuenta desde la pantalla de login.

Comandos útiles:

| Acción | Comando |
|---|---|
| Levantar en segundo plano | `docker compose up --build -d` |
| Ver el estado de los contenedores | `docker compose ps` |
| Ver logs de un servicio | `docker compose logs -f prestamos-service` |
| Ver las notificaciones en vivo | `docker compose logs -f notificaciones-service` |
| Detener todo (conserva los datos) | `docker compose down` |
| Borrar los datos y empezar de cero | `docker compose down -v` |
| Estado de cada microservicio | abrir http://localhost:3000/api/salud |
| Documentación de la API | abrir http://localhost:3000/docs |

### Ver la base de datos
Conéctate con DBeaver o pgAdmin a `localhost:5432` con el usuario de la base
que quieras ver (por ejemplo `prestamos_user` / `prestamos_pass` para
`prestamos_db`). Desde la terminal:

```powershell
docker compose exec postgres psql -U prestamos_user -d prestamos_db
```

Las tablas y los datos de demostración se crean solos la **primera vez** que
arranca PostgreSQL, a partir de los scripts de `db/`. Si modificas esos
scripts, ejecuta `docker compose down -v` para que se vuelvan a aplicar.

## Documentación de la API (OpenAPI / Swagger)

Con el sistema levantado, abre **http://localhost:3000/docs**.

- Cada microservicio tiene su propio `openapi.yaml` y lo publica en
  `GET /openapi.yaml`. El gateway los reúne en una sola página de Swagger UI,
  con un selector (*Select a definition*) para cambiar de servicio.
- Cada documento explica también lo que no se ve en las rutas: la saga del
  préstamo, la caché, los eventos que se publican y qué base usa el servicio.
- Las rutas internas aparecen en la etiqueta **Interno** como referencia. El
  gateway no las expone, así que "Try it out" no funciona con ellas.

**Para probar con "Try it out":**
1. En *auth-service*, abre `POST /api/auth/login` → **Try it out** →
   **Execute**. El ejemplo ya trae la cuenta de demostración.
2. Copia el `token` de la respuesta.
3. Pulsa **Authorize** (arriba a la derecha), pégalo y aplica.
4. Cambia de servicio en el selector y prueba cualquier ruta. El token se
   conserva en todos los servicios.

## API

El cliente solo habla con el gateway (`http://localhost:3000/api`). Las rutas
son las mismas que en la v1, más `logout` y `notificaciones`.

| Método y ruta | Servicio | Acceso |
|---|---|---|
| `POST /api/auth/login` | auth | Público |
| `GET /api/auth/registro-disponible` | auth | Público |
| `POST /api/auth/registro` | auth | Público (según configuración) |
| `GET /api/auth/me` | auth | JWT |
| `POST /api/auth/logout` | auth | JWT |
| `/api/materiales` (CRUD, `categorias`) | catálogo | JWT |
| `/api/usuarios` (CRUD, `estadisticas`) | prestatarios | JWT |
| `/api/prestamos` (préstamos, renovar, devolver, multas, pagar, opciones) | préstamos | JWT |
| `GET /api/notificaciones` | notificaciones | JWT |
| `GET /api/salud` | gateway | Público |

Rutas internas (solo entre servicios, con `x-clave-interna`):

| Ruta | Servicio | La usa |
|---|---|---|
| `GET /internal/materiales/:id`, `GET /internal/materiales/prestables` | catálogo | préstamos |
| `POST /internal/materiales/:id/reservar`, `.../liberar` | catálogo | préstamos |
| `GET /internal/prestatarios`, `GET /internal/prestatarios/:id` | prestatarios | préstamos |
| `POST /internal/prestamos/resumen-prestatarios` | préstamos | prestatarios |

## Pruebas

Cada servicio tiene pruebas unitarias de sus reglas (las de la v1, divididas
por servicio). No necesitan Docker ni base de datos:

```powershell
cd .\prestamos-service
npm install
npm test
```

## Datos de demostración

- 13 materiales de todos los tipos.
- 11 prestatarios: internos de cada perfil, uno externo y uno con la
  credencial vencida.
- 6 préstamos: activos, vencidos, uno devuelto a tiempo y uno devuelto con
  multa pendiente.

## Diferencias con la v1

| Aspecto | v1 (capas) | v2 (microservicios) |
|---|---|---|
| Despliegue | Un servidor Express | 6 servicios + gateway en contenedores |
| Base de datos | Una base en Supabase | 4 bases separadas en PostgreSQL (Docker) |
| Integridad entre tablas | Llaves foráneas y transacción única | Validación por API, saga con compensación |
| Concurrencia en préstamos | `SELECT ... FOR UPDATE` | Candado distribuido en Redis |
| Sesión | JWT sin cierre real | JWT + lista negra en Redis + límite de intentos |
| Rendimiento del catálogo | Consulta directa | Caché *cache-aside* en Redis |
| Avisos | — | Eventos pub/sub + notificaciones-service |
| Arranque | Dos terminales y un `.env` con Supabase | `docker compose up` |
| Documentación de la API | Tabla en el README | OpenAPI por servicio + Swagger UI en `/docs` |
