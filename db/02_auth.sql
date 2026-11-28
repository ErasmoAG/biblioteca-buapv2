-- Base del auth-service: cuentas del personal bibliotecario (los únicos que
-- inician sesión).
\connect auth_db
SET ROLE auth_user;

CREATE TABLE cuentas (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR NOT NULL,
  fecha_registro DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Cuenta de demostración (solo desarrollo local):
--   correo:     admin@biblioteca.buap.mx
--   contraseña: Biblioteca2026
INSERT INTO cuentas (nombre, email, password_hash) VALUES
  ('Bibliotecaria de demostración', 'admin@biblioteca.buap.mx',
   '$2b$10$lRseBHH3vB1/m/VM1BTVHeGS8gs7E/Uypfy95nPb5OaWCv2u9AYcu');
