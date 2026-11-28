-- Se ejecuta solo la primera vez que arranca el contenedor de PostgreSQL.
-- Patrón "database per service": cada microservicio tiene su propia base y
-- su propio usuario, y ningún usuario puede conectarse a la base de otro.
--
-- Las contraseñas son solo para desarrollo local (deben coincidir con las de
-- docker-compose.yml). No uses estos valores en un servidor real.

CREATE ROLE auth_user         LOGIN PASSWORD 'auth_pass';
CREATE ROLE catalogo_user     LOGIN PASSWORD 'catalogo_pass';
CREATE ROLE prestatarios_user LOGIN PASSWORD 'prestatarios_pass';
CREATE ROLE prestamos_user    LOGIN PASSWORD 'prestamos_pass';

CREATE DATABASE auth_db         OWNER auth_user;
CREATE DATABASE catalogo_db     OWNER catalogo_user;
CREATE DATABASE prestatarios_db OWNER prestatarios_user;
CREATE DATABASE prestamos_db    OWNER prestamos_user;

-- Por defecto cualquier usuario puede conectarse a cualquier base; se quita.
REVOKE CONNECT ON DATABASE auth_db         FROM PUBLIC;
REVOKE CONNECT ON DATABASE catalogo_db     FROM PUBLIC;
REVOKE CONNECT ON DATABASE prestatarios_db FROM PUBLIC;
REVOKE CONNECT ON DATABASE prestamos_db    FROM PUBLIC;

GRANT CONNECT ON DATABASE auth_db         TO auth_user;
GRANT CONNECT ON DATABASE catalogo_db     TO catalogo_user;
GRANT CONNECT ON DATABASE prestatarios_db TO prestatarios_user;
GRANT CONNECT ON DATABASE prestamos_db    TO prestamos_user;
