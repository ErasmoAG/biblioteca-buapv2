-- Base del prestamos-service (RF3 y RF4).
-- id_usuario e id_material ya no son llaves foráneas: apuntan a datos que
-- viven en otras bases (prestatarios_db y catalogo_db). El servicio valida
-- que existan llamando a esos microservicios antes de guardar.
--
-- Las columnas "copia" (usuario_nombre, material_titulo, ...) guardan los
-- datos tal como estaban al prestar, para listar sin hacer JOIN entre bases.
\connect prestamos_db
SET ROLE prestamos_user;

CREATE TABLE prestamos (
  id SERIAL PRIMARY KEY,
  id_usuario INT NOT NULL,
  id_material INT NOT NULL,
  fecha_prestamo DATE NOT NULL DEFAULT CURRENT_DATE,
  fecha_vencimiento DATE NOT NULL,
  renovaciones_usadas INT NOT NULL DEFAULT 0,
  estado VARCHAR(10) NOT NULL DEFAULT 'activo'
    CHECK (estado IN ('activo', 'devuelto', 'atrasado')),
  fecha_devolucion DATE,
  -- Copia de datos del prestatario
  usuario_nombre VARCHAR(150) NOT NULL,
  perfil_prestatario VARCHAR(40),
  matricula_o_num_trabajador VARCHAR(30),
  -- Copia de datos del material
  material_tipo VARCHAR(30) NOT NULL,
  material_titulo VARCHAR(200) NOT NULL,
  material_autor VARCHAR(150),
  material_signatura VARCHAR(60),
  material_marca VARCHAR(60),
  material_modelo VARCHAR(60),
  CONSTRAINT prestamos_renovaciones_rango CHECK (renovaciones_usadas BETWEEN 0 AND 2),
  CONSTRAINT prestamos_fechas_coherentes CHECK (
    fecha_vencimiento >= fecha_prestamo
    AND (fecha_devolucion IS NULL OR fecha_devolucion >= fecha_prestamo)
  )
);

-- multas sí conserva su llave foránea: vive en la misma base que prestamos.
CREATE TABLE multas (
  id SERIAL PRIMARY KEY,
  id_prestamo INT NOT NULL REFERENCES prestamos(id),
  dias_atraso INT NOT NULL,
  monto NUMERIC NOT NULL,
  pagada BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX prestamos_activos_usuario_idx
  ON prestamos (id_usuario, fecha_vencimiento)
  WHERE fecha_devolucion IS NULL AND estado <> 'devuelto';

CREATE UNIQUE INDEX multas_una_por_prestamo_idx ON multas (id_prestamo);

-- Préstamos de demostración, coherentes con la disponibilidad del catálogo
-- (03_catalogo.sql) y con los prestatarios (04_prestatarios.sql).
INSERT INTO prestamos (id, id_usuario, id_material, fecha_prestamo, fecha_vencimiento,
  renovaciones_usadas, estado, fecha_devolucion, usuario_nombre, perfil_prestatario,
  matricula_o_num_trabajador, material_tipo, material_titulo, material_autor,
  material_signatura, material_marca, material_modelo)
VALUES
  -- Activo, a tiempo
  (1, 1, 1, CURRENT_DATE - 3, CURRENT_DATE + 12, 0, 'activo', NULL,
   'Ana Martínez', 'licenciatura', 'BUAP-LIC-001', 'libro', 'Cien años de soledad', 'Gabriel García Márquez', NULL, NULL, NULL),
  -- Vencido hace 5 días
  (2, 2, 2, CURRENT_DATE - 20, CURRENT_DATE - 5, 0, 'activo', NULL,
   'Bruno Hernández', 'licenciatura', 'BUAP-LIC-002', 'libro', 'Introducción a la programación', 'María López', NULL, NULL, NULL),
  -- Vencido hace 3 días
  (3, 6, 3, CURRENT_DATE - 23, CURRENT_DATE - 3, 0, 'activo', NULL,
   'Fernando Cruz', 'doctorado', 'BUAP-DOC-001', 'libro', 'Arquitectura de software en la práctica', 'Len Bass', NULL, NULL, NULL),
  -- Equipo prestado (laptop)
  (4, 7, 13, CURRENT_DATE - 2, CURRENT_DATE + 5, 0, 'activo', NULL,
   'Gabriela Ruiz', 'estudiante_instituto', 'BUAP-IE-001', 'equipo_computo', 'Laptop para préstamo', NULL, NULL, 'Dell', 'Latitude 5440'),
  -- Devuelto con 8 días de atraso: genera multa pendiente
  (5, 5, 4, CURRENT_DATE - 30, CURRENT_DATE - 10, 0, 'devuelto', CURRENT_DATE - 2,
   'Elena Flores', 'maestria', 'BUAP-MAE-001', 'libro', 'El principito', 'Antoine de Saint-Exupéry', NULL, NULL, NULL),
  -- Devuelto a tiempo
  (6, 3, 5, CURRENT_DATE - 14, CURRENT_DATE + 1, 0, 'devuelto', CURRENT_DATE - 4,
   'Camila Torres', 'preparatoria', 'BUAP-PREPA-001', 'libro', 'Cálculo de una variable', 'James Stewart', NULL, NULL, NULL);

INSERT INTO multas (id_prestamo, dias_atraso, monto, pagada) VALUES (5, 8, 10.40, FALSE);

SELECT setval('prestamos_id_seq', (SELECT MAX(id) FROM prestamos));
