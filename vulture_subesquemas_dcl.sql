-- ============================================================================
-- VULTURE - NIVEL EXTERNO: SUBESQUEMAS (VISTAS) Y SEGURIDAD DCL (GRANT/REVOKE)
-- Motor objetivo: MySQL 8.0 | Base: vulture_final
-- ============================================================================

USE vulture_final;

-- ----------------------------------------------------------------------------
-- 1. SUBESQUEMA CLIENTE: Catálogo público con disponibilidad real
--    (Subconjunto horizontal: activo = 1; vertical: sin datos internos)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_subesquema_catalogo_cliente AS
SELECT
  s.id_sku,
  s.codigo_sku,
  s.nombre_sku,
  c.nombre_categoria,
  s.region_cultural,
  s.genero,
  s.talla,
  s.precio_renta_actual,
  COUNT(pf.id_pieza) AS unidades_disponibles
FROM skus s
INNER JOIN categorias c
  ON c.id_categoria = s.id_categoria
LEFT JOIN piezas_fisicas pf
  ON pf.id_sku = s.id_sku
 AND pf.activo = 1
 AND pf.estado_fisico = 'DISPONIBLE'
 AND NOT EXISTS (
   SELECT 1
   FROM detalle_renta dr
   INNER JOIN rentas r
     ON r.id_renta = dr.id_renta
   WHERE dr.id_pieza = pf.id_pieza
     AND r.estatus_renta = 'ACTIVA'
     AND dr.condicion_devolucion = 'PENDIENTE'
 )
WHERE s.activo = 1
  AND c.activo = 1
GROUP BY
  s.id_sku,
  s.codigo_sku,
  s.nombre_sku,
  c.nombre_categoria,
  s.region_cultural,
  s.genero,
  s.talla,
  s.precio_renta_actual;

-- ----------------------------------------------------------------------------
-- 2. SUBESQUEMA EMPLEADO (MOSTRADOR): Rentas vigentes y control de inventario
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_subesquema_operacion_mostrador AS
SELECT
  r.id_renta,
  r.estatus_renta,
  r.fecha_inicio,
  r.fecha_fin_estimada,
  cl.nombre_cliente,
  cl.telefono,
  pf.numero_serie,
  s.nombre_sku,
  s.talla,
  dr.condicion_devolucion
FROM rentas r
INNER JOIN clientes cl
  ON cl.id_cliente = r.id_cliente
INNER JOIN detalle_renta dr
  ON dr.id_renta = r.id_renta
INNER JOIN piezas_fisicas pf
  ON pf.id_pieza = dr.id_pieza
INNER JOIN skus s
  ON s.id_sku = pf.id_sku
WHERE r.estatus_renta IN ('RESERVADA', 'ACTIVA');

CREATE OR REPLACE VIEW vw_subesquema_inventario_operativo AS
SELECT
  pf.id_pieza,
  pf.numero_serie,
  pf.estado_fisico,
  s.codigo_sku,
  s.nombre_sku,
  c.nombre_categoria,
  s.talla,
  s.precio_renta_actual
FROM piezas_fisicas pf
INNER JOIN skus s
  ON s.id_sku = pf.id_sku
INNER JOIN categorias c
  ON c.id_categoria = s.id_categoria
WHERE pf.activo = 1
  AND s.activo = 1;

-- ----------------------------------------------------------------------------
-- 3. SUBESQUEMA ADMINISTRADOR: Auditoría financiera de pagos
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_subesquema_auditoria_pagos AS
SELECT
  p.id_pago,
  p.fecha_pago,
  p.id_renta,
  cl.nombre_cliente,
  r.estatus_renta,
  p.metodo_pago,
  p.monto,
  p.referencia_unica
FROM pagos p
INNER JOIN rentas r
  ON r.id_renta = p.id_renta
INNER JOIN clientes cl
  ON cl.id_cliente = r.id_cliente;

-- ============================================================================
-- CONTROL DE ACCESO DISCRECIONAL (CUENTAS Y PRIVILEGIOS DCL)
-- ============================================================================

DROP USER IF EXISTS 'vulture_cliente'@'localhost';
DROP USER IF EXISTS 'vulture_empleado'@'localhost';
DROP USER IF EXISTS 'vulture_admin'@'localhost';

CREATE USER 'vulture_cliente'@'localhost'  IDENTIFIED BY 'VultureCli2026!';
CREATE USER 'vulture_empleado'@'localhost' IDENTIFIED BY 'VultureEmp2026!';
CREATE USER 'vulture_admin'@'localhost'    IDENTIFIED BY 'VultureAdm2026!';

-- A) Permisos del perfil CLIENTE (solo lectura sobre su subesquema)
GRANT SELECT
  ON vulture_final.vw_subesquema_catalogo_cliente
  TO 'vulture_cliente'@'localhost';

-- B) Permisos del perfil EMPLEADO (operación de mostrador, sin DELETE ni tarifas)
GRANT SELECT
  ON vulture_final.vw_subesquema_operacion_mostrador
  TO 'vulture_empleado'@'localhost';

GRANT SELECT
  ON vulture_final.vw_subesquema_inventario_operativo
  TO 'vulture_empleado'@'localhost';

GRANT SELECT
  ON vulture_final.vw_resumen_rentas
  TO 'vulture_empleado'@'localhost';

GRANT SELECT, INSERT
  ON vulture_final.clientes
  TO 'vulture_empleado'@'localhost';

GRANT SELECT, INSERT
  ON vulture_final.rentas
  TO 'vulture_empleado'@'localhost';

GRANT SELECT, INSERT
  ON vulture_final.detalle_renta
  TO 'vulture_empleado'@'localhost';

GRANT SELECT, INSERT
  ON vulture_final.pagos
  TO 'vulture_empleado'@'localhost';

GRANT SELECT
  ON vulture_final.categorias
  TO 'vulture_empleado'@'localhost';

GRANT SELECT
  ON vulture_final.skus
  TO 'vulture_empleado'@'localhost';

GRANT SELECT
  ON vulture_final.piezas_fisicas
  TO 'vulture_empleado'@'localhost';

-- Privilegios UPDATE granulares a nivel de columna (protege precios y descuentos)
GRANT UPDATE (estado_fisico)
  ON vulture_final.piezas_fisicas
  TO 'vulture_empleado'@'localhost';

GRANT UPDATE (estatus_renta)
  ON vulture_final.rentas
  TO 'vulture_empleado'@'localhost';

GRANT UPDATE (condicion_devolucion)
  ON vulture_final.detalle_renta
  TO 'vulture_empleado'@'localhost';

-- C) Permisos del perfil ADMINISTRADOR (control total con capacidad de delegar)
GRANT ALL PRIVILEGES
  ON vulture_final.*
  TO 'vulture_admin'@'localhost'
  WITH GRANT OPTION;

FLUSH PRIVILEGES;

-- ============================================================================
-- EJEMPLO DE REVOCACIÓN (DCL REVOKE - para documentar o probar revocaciones)
-- ============================================================================
-- REVOKE UPDATE (estatus_renta) ON vulture_final.rentas FROM 'vulture_empleado'@'localhost';
-- FLUSH PRIVILEGES;
