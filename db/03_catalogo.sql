-- Base del catalogo-service (RF1 y RF5).
\connect catalogo_db
SET ROLE catalogo_user;

CREATE TABLE materiales (
  id SERIAL PRIMARY KEY,
  tipo VARCHAR(30) NOT NULL
    CHECK (tipo IN (
      'libro', 'tesis', 'revista', 'material_especial', 'cd', 'dvd',
      'ipad', 'equipo_computo'
    )),
  titulo VARCHAR(200) NOT NULL,
  autor VARCHAR(150),
  categoria VARCHAR(100),
  ejemplares_totales INT NOT NULL DEFAULT 1,
  ejemplares_disponibles INT NOT NULL DEFAULT 1,
  solo_consulta BOOLEAN NOT NULL DEFAULT FALSE,
  signatura VARCHAR(60),
  editorial VARCHAR(120),
  anio INT CHECK (anio >= 1400 AND anio <= 2100),
  isbn_issn VARCHAR(20),
  grado_academico VARCHAR(20)
    CHECK (grado_academico IN ('licenciatura', 'maestria', 'doctorado')),
  marca VARCHAR(60),
  modelo VARCHAR(60),
  numero_serie VARCHAR(80),
  dias_prestamo INT CHECK (dias_prestamo > 0),
  CONSTRAINT materiales_solo_consulta_por_tipo CHECK (
    tipo NOT IN ('tesis', 'revista', 'material_especial')
    OR solo_consulta IS TRUE
  ),
  CONSTRAINT materiales_equipo_una_unidad CHECK (
    tipo NOT IN ('ipad', 'equipo_computo') OR ejemplares_totales = 1
  ),
  -- Antes la disponibilidad se recalculaba contando préstamos (otra tabla).
  -- Ahora el catálogo no ve los préstamos, así que la base protege el rango.
  CONSTRAINT materiales_disponibles_en_rango CHECK (
    ejemplares_disponibles BETWEEN 0 AND ejemplares_totales
  )
);

CREATE UNIQUE INDEX materiales_numero_serie_unico
  ON materiales (numero_serie)
  WHERE numero_serie IS NOT NULL;

-- Datos de demostración. Los ids son fijos porque los préstamos de
-- demostración (05_prestamos.sql) los referencian. La disponibilidad ya
-- descuenta los préstamos activos de demostración.
INSERT INTO materiales (id, tipo, titulo, autor, categoria, ejemplares_totales,
  ejemplares_disponibles, solo_consulta, editorial, anio, isbn_issn,
  grado_academico, marca, modelo, numero_serie, dias_prestamo)
VALUES
  (1, 'libro', 'Cien años de soledad', 'Gabriel García Márquez', 'Literatura', 5, 4, FALSE, 'Diana', 2015, NULL, NULL, NULL, NULL, NULL, NULL),
  (2, 'libro', 'Introducción a la programación', 'María López', 'Computación', 3, 2, FALSE, 'Alfaomega', 2021, NULL, NULL, NULL, NULL, NULL, NULL),
  (3, 'libro', 'Arquitectura de software en la práctica', 'Len Bass', 'Computación', 4, 3, FALSE, 'Pearson', 2022, NULL, NULL, NULL, NULL, NULL, NULL),
  (4, 'libro', 'El principito', 'Antoine de Saint-Exupéry', 'Literatura', 6, 6, FALSE, 'Salamandra', 2018, NULL, NULL, NULL, NULL, NULL, NULL),
  (5, 'libro', 'Cálculo de una variable', 'James Stewart', 'Matemáticas', 8, 8, FALSE, 'Cengage', 2020, NULL, NULL, NULL, NULL, NULL, NULL),
  (6, 'tesis', 'Sistemas de información bibliotecaria', 'Andrea Martínez', 'Ingeniería', 1, 1, TRUE, NULL, 2024, NULL, 'maestria', NULL, NULL, NULL, NULL),
  (7, 'revista', 'Revista de ciencias y tecnología', NULL, 'Ciencia', 4, 4, TRUE, 'Ediciones Universitarias', 2023, NULL, NULL, NULL, NULL, NULL, NULL),
  (8, 'material_especial', 'Colección fotográfica regional', NULL, 'Archivo histórico', 1, 1, TRUE, NULL, 2020, NULL, NULL, NULL, NULL, NULL, NULL),
  (9, 'cd', 'Música tradicional poblana', 'Ensamble Universitario', 'Música', 2, 2, FALSE, NULL, 2019, NULL, NULL, NULL, NULL, NULL, NULL),
  (10, 'cd', 'Huapango y son huasteco', 'Varios intérpretes', 'Música tradicional mexicana', 2, 2, FALSE, NULL, 2017, NULL, NULL, NULL, NULL, NULL, NULL),
  (11, 'dvd', 'Documental de divulgación científica', 'Producción Universitaria', 'Documental', 2, 2, FALSE, NULL, 2022, NULL, NULL, NULL, NULL, NULL, NULL),
  (12, 'ipad', 'iPad para préstamo', NULL, 'Tableta', 1, 1, FALSE, NULL, NULL, NULL, NULL, 'Apple', 'iPad 10.ª generación', 'BUAP-IPAD-0001', 7),
  (13, 'equipo_computo', 'Laptop para préstamo', NULL, 'Laptop', 1, 0, FALSE, NULL, NULL, NULL, NULL, 'Dell', 'Latitude 5440', 'BUAP-PC-0001', 7);

SELECT setval('materiales_id_seq', (SELECT MAX(id) FROM materiales));
