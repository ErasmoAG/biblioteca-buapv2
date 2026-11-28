-- Base del prestatarios-service (RF2).
-- En la v1 los prestatarios y los bibliotecarios compartían la tabla
-- "usuarios". Ahora los bibliotecarios viven en auth_db.cuentas y aquí solo
-- quedan las personas que reciben préstamos (no inician sesión).
\connect prestatarios_db
SET ROLE prestatarios_user;

CREATE TABLE prestatarios (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  tipo_prestatario VARCHAR(30)
    CHECK (tipo_prestatario IN (
      'prepa_lic_tecnica', 'posgrado', 'investigador_instituto', 'externo'
    )),
  perfil_prestatario VARCHAR(40) NOT NULL
    CHECK (perfil_prestatario IN (
      'preparatoria', 'licenciatura', 'carrera_tecnica', 'egresado_pasante',
      'intercambio', 'trabajador_administrativo', 'jubilado', 'docente',
      'maestria', 'doctorado', 'investigador', 'estudiante_instituto',
      'externo', 'pendiente_clasificacion'
    )),
  matricula_o_num_trabajador VARCHAR(30),
  vigencia_credencial DATE,
  fecha_actualizacion_registro DATE,
  fecha_registro DATE NOT NULL DEFAULT CURRENT_DATE,
  CONSTRAINT prestatarios_perfil_grupo_coherente CHECK (
    (
      perfil_prestatario IN (
        'preparatoria', 'licenciatura', 'carrera_tecnica', 'egresado_pasante',
        'intercambio', 'trabajador_administrativo', 'jubilado'
      )
      AND tipo_prestatario = 'prepa_lic_tecnica'
    )
    OR (perfil_prestatario IN ('docente', 'maestria', 'doctorado') AND tipo_prestatario = 'posgrado')
    OR (perfil_prestatario IN ('investigador', 'estudiante_instituto') AND tipo_prestatario = 'investigador_instituto')
    OR (perfil_prestatario = 'externo' AND tipo_prestatario = 'externo')
    OR (
      perfil_prestatario = 'pendiente_clasificacion'
      AND (tipo_prestatario IS NULL
           OR tipo_prestatario IN ('prepa_lic_tecnica', 'posgrado', 'investigador_instituto'))
    )
  )
);

CREATE UNIQUE INDEX prestatarios_identificador_unico
  ON prestatarios (LOWER(BTRIM(matricula_o_num_trabajador)))
  WHERE perfil_prestatario IS DISTINCT FROM 'externo'
    AND NULLIF(BTRIM(matricula_o_num_trabajador), '') IS NOT NULL;

-- Datos de demostración (ids fijos: los préstamos de demostración los usan).
INSERT INTO prestatarios (id, nombre, tipo_prestatario, perfil_prestatario,
  matricula_o_num_trabajador, vigencia_credencial, fecha_actualizacion_registro)
VALUES
  (1, 'Ana Martínez', 'prepa_lic_tecnica', 'licenciatura', 'BUAP-LIC-001', CURRENT_DATE + 365, CURRENT_DATE),
  (2, 'Bruno Hernández', 'prepa_lic_tecnica', 'licenciatura', 'BUAP-LIC-002', CURRENT_DATE + 365, CURRENT_DATE),
  (3, 'Camila Torres', 'prepa_lic_tecnica', 'preparatoria', 'BUAP-PREPA-001', CURRENT_DATE + 365, CURRENT_DATE),
  (4, 'Diego Ramírez', 'prepa_lic_tecnica', 'carrera_tecnica', 'BUAP-TEC-001', CURRENT_DATE + 20, CURRENT_DATE),
  (5, 'Elena Flores', 'posgrado', 'maestria', 'BUAP-MAE-001', CURRENT_DATE + 365, CURRENT_DATE),
  (6, 'Fernando Cruz', 'posgrado', 'doctorado', 'BUAP-DOC-001', CURRENT_DATE + 365, CURRENT_DATE),
  (7, 'Gabriela Ruiz', 'investigador_instituto', 'estudiante_instituto', 'BUAP-IE-001', CURRENT_DATE + 365, CURRENT_DATE),
  (8, 'Hugo Castillo', 'prepa_lic_tecnica', 'intercambio', 'BUAP-LIC-003', CURRENT_DATE + 365, CURRENT_DATE),
  (9, 'Irene Morales', 'posgrado', 'docente', 'BUAP-TRAB-001', CURRENT_DATE - 30, CURRENT_DATE),
  (10, 'Jorge Salinas', 'externo', 'externo', NULL, NULL, NULL),
  (11, 'Karla Núñez', 'investigador_instituto', 'investigador', 'BUAP-INV-001', CURRENT_DATE + 365, CURRENT_DATE);

SELECT setval('prestatarios_id_seq', (SELECT MAX(id) FROM prestatarios));
