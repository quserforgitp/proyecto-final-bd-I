-- ============================================================================
-- VULTURE - ESQUEMA FINAL NORMALIZADO (3FN / FNBC)
-- Motor objetivo: MySQL 8.0
-- Contenido: 7 tablas base en 3FN + vista calculada vw_resumen_rentas + datos
-- ============================================================================

DROP DATABASE IF EXISTS vulture_final;
CREATE DATABASE vulture_final
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE vulture_final;

-- ----------------------------------------------------------------------------
-- 1. CATEGORIAS (Maestra)
-- ----------------------------------------------------------------------------
CREATE TABLE categorias (
  id_categoria     INT NOT NULL AUTO_INCREMENT,
  nombre_categoria VARCHAR(50) NOT NULL,
  activo           TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id_categoria),
  UNIQUE KEY uq_categorias_nombre (nombre_categoria)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 2. SKUS (Maestra - Catálogo comercial de modelos)
-- ----------------------------------------------------------------------------
CREATE TABLE skus (
  id_sku              INT NOT NULL AUTO_INCREMENT,
  id_categoria        INT NOT NULL,
  codigo_sku          VARCHAR(50) NOT NULL,
  nombre_sku          VARCHAR(100) NOT NULL,
  region_cultural     VARCHAR(80) NOT NULL,
  genero              ENUM('FEMENINO', 'MASCULINO', 'UNISEX') NOT NULL DEFAULT 'UNISEX',
  talla               VARCHAR(20) NOT NULL,
  precio_renta_actual DECIMAL(10,2) NOT NULL,
  activo              TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id_sku),
  UNIQUE KEY uq_skus_codigo (codigo_sku),
  KEY idx_skus_categoria (id_categoria),
  CONSTRAINT fk_skus_categoria
    FOREIGN KEY (id_categoria) REFERENCES categorias (id_categoria)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_skus_precio CHECK (precio_renta_actual > 0)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 3. PIEZAS_FISICAS (Maestra - Inventario tangible con número de serie)
-- ----------------------------------------------------------------------------
CREATE TABLE piezas_fisicas (
  id_pieza      INT NOT NULL AUTO_INCREMENT,
  id_sku        INT NOT NULL,
  numero_serie  VARCHAR(50) NOT NULL,
  estado_fisico ENUM('DISPONIBLE', 'MANTENIMIENTO', 'PERDIDA', 'RETIRADA') NOT NULL DEFAULT 'DISPONIBLE',
  activo        TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id_pieza),
  UNIQUE KEY uq_piezas_numero_serie (numero_serie),
  KEY idx_piezas_sku (id_sku),
  CONSTRAINT fk_piezas_sku
    FOREIGN KEY (id_sku) REFERENCES skus (id_sku)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 4. CLIENTES (Maestra - Arrendatarios)
-- ----------------------------------------------------------------------------
CREATE TABLE clientes (
  id_cliente     INT NOT NULL AUTO_INCREMENT,
  nombre_cliente VARCHAR(120) NOT NULL,
  telefono       VARCHAR(15) NOT NULL,
  correo         VARCHAR(150) NOT NULL,
  calle_numero   VARCHAR(120) NOT NULL,
  colonia        VARCHAR(80) NOT NULL,
  ciudad         VARCHAR(100) NOT NULL,
  activo         TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id_cliente),
  UNIQUE KEY uq_clientes_telefono (telefono),
  UNIQUE KEY uq_clientes_correo (correo)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 5. RENTAS (Transaccional - Cabecera de reservas y rentas)
-- ----------------------------------------------------------------------------
CREATE TABLE rentas (
  id_renta           INT NOT NULL AUTO_INCREMENT,
  id_cliente         INT NOT NULL,
  fecha_inicio       DATE NOT NULL,
  fecha_fin_estimada DATE NOT NULL,
  descuento          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  estatus_renta      ENUM('RESERVADA', 'ACTIVA', 'FINALIZADA', 'CANCELADA') NOT NULL DEFAULT 'RESERVADA',
  created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id_renta),
  KEY idx_rentas_cliente (id_cliente),
  KEY idx_rentas_estatus_fechas (estatus_renta, fecha_inicio, fecha_fin_estimada),
  CONSTRAINT fk_rentas_cliente
    FOREIGN KEY (id_cliente) REFERENCES clientes (id_cliente)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_rentas_fechas    CHECK (fecha_fin_estimada >= fecha_inicio),
  CONSTRAINT chk_rentas_descuento CHECK (descuento >= 0)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 6. DETALLE_RENTA (Transaccional - Asignación pieza-renta y precio histórico)
-- ----------------------------------------------------------------------------
CREATE TABLE detalle_renta (
  id_renta                  INT NOT NULL,
  id_pieza                  INT NOT NULL,
  precio_unitario_historico DECIMAL(10,2) NOT NULL,
  condicion_devolucion      ENUM('PENDIENTE', 'BUENA', 'REQUIERE_LAVADO', 'DANADA', 'PERDIDA') NOT NULL DEFAULT 'PENDIENTE',
  created_at                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id_renta, id_pieza),
  KEY idx_detalle_renta_pieza (id_pieza),
  CONSTRAINT fk_detalle_renta_renta
    FOREIGN KEY (id_renta) REFERENCES rentas (id_renta)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_detalle_renta_pieza
    FOREIGN KEY (id_pieza) REFERENCES piezas_fisicas (id_pieza)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_detalle_renta_precio CHECK (precio_unitario_historico > 0)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 7. PAGOS (Transaccional - Abonos y liquidaciones múltiples por renta)
-- ----------------------------------------------------------------------------
CREATE TABLE pagos (
  id_pago          INT NOT NULL AUTO_INCREMENT,
  id_renta         INT NOT NULL,
  monto            DECIMAL(10,2) NOT NULL,
  fecha_pago       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metodo_pago      ENUM('EFECTIVO', 'TRANSFERENCIA', 'TARJETA') NOT NULL,
  referencia_unica VARCHAR(100) DEFAULT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id_pago),
  UNIQUE KEY uq_pagos_referencia (referencia_unica),
  KEY idx_pagos_renta_fecha (id_renta, fecha_pago),
  CONSTRAINT fk_pagos_renta
    FOREIGN KEY (id_renta) REFERENCES rentas (id_renta)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_pagos_monto CHECK (monto > 0)
) ENGINE=InnoDB;

-- ============================================================================
-- VISTA CALCULADA PARA LÓGICA FINANCIERA (RNF-06)
-- ============================================================================
CREATE VIEW vw_resumen_rentas AS
SELECT
  r.id_renta,
  r.id_cliente,
  c.nombre_cliente,
  r.fecha_inicio,
  r.fecha_fin_estimada,
  r.estatus_renta,
  COALESCE(dr.total_piezas, 0) AS total_piezas,
  COALESCE(dr.importe_total, 0.00) AS importe_total,
  r.descuento,
  GREATEST(COALESCE(dr.importe_total, 0.00) - r.descuento, 0.00) AS importe_final,
  COALESCE(pg.total_pagado, 0.00) AS total_pagado,
  GREATEST(
    GREATEST(COALESCE(dr.importe_total, 0.00) - r.descuento, 0.00) - COALESCE(pg.total_pagado, 0.00),
    0.00
  ) AS saldo_pendiente
FROM rentas r
INNER JOIN clientes c
  ON c.id_cliente = r.id_cliente
LEFT JOIN (
  SELECT
    id_renta,
    COUNT(*) AS total_piezas,
    SUM(precio_unitario_historico) AS importe_total
  FROM detalle_renta
  GROUP BY id_renta
) dr
  ON dr.id_renta = r.id_renta
LEFT JOIN (
  SELECT
    id_renta,
    SUM(monto) AS total_pagado
  FROM pagos
  GROUP BY id_renta
) pg
  ON pg.id_renta = r.id_renta;

-- ============================================================================
-- DATOS DE PRUEBA (Coherentes con el dominio y listos para el CRUD web)
-- ============================================================================

INSERT INTO categorias (id_categoria, nombre_categoria) VALUES
  (1, 'Sombrero'),
  (2, 'Falda'),
  (3, 'Blusa'),
  (4, 'Accesorios');

INSERT INTO skus
  (id_sku, id_categoria, codigo_sku, nombre_sku, region_cultural, genero, talla, precio_renta_actual)
VALUES
  (1, 1, 'SOM-CHARRO-NEG',   'Sombrero de Charro Negro',       'Jalisco',   'UNISEX',   '58', 280.00),
  (2, 2, 'FAL-JALISCO-ROJ',  'Falda Jalisco Roja',             'Jalisco',   'FEMENINO', 'M',  400.00),
  (3, 3, 'BLU-JALISCO-BLA',  'Blusa Jalisco Blanca',           'Jalisco',   'FEMENINO', 'M',  300.00),
  (4, 4, 'HUA-MICHOACAN-26', 'Huarache Danza de los Viejitos', 'Michoacán', 'UNISEX',   '26', 100.00);

INSERT INTO piezas_fisicas (id_pieza, id_sku, numero_serie, estado_fisico) VALUES
  (1, 1, 'SN-SOM-001', 'DISPONIBLE'),
  (2, 1, 'SN-SOM-002', 'DISPONIBLE'),
  (3, 2, 'SN-FAL-001', 'DISPONIBLE'),
  (4, 2, 'SN-FAL-002', 'MANTENIMIENTO'),
  (5, 3, 'SN-BLU-001', 'DISPONIBLE'),
  (6, 3, 'SN-BLU-002', 'DISPONIBLE'),
  (7, 4, 'SN-HUA-001', 'DISPONIBLE'),
  (8, 4, 'SN-HUA-002', 'DISPONIBLE');

INSERT INTO clientes
  (id_cliente, nombre_cliente, telefono, correo, calle_numero, colonia, ciudad)
VALUES
  (1, 'Juan Pérez',     '4431000002', 'juan@cliente.com',   'Calle Uno #10',   'Centro',            'Morelia'),
  (2, 'María López',    '4431000003', 'maria@cliente.com',  'Calle Dos #20',   'Centro',            'Guadalajara'),
  (3, 'Carlos Ramírez', '4431000004', 'carlos@cliente.com', 'Av. Madero #350', 'Chapultepec Norte', 'Morelia');

INSERT INTO rentas
  (id_renta, id_cliente, fecha_inicio, fecha_fin_estimada, descuento, estatus_renta)
VALUES
  (1, 1, '2026-11-10', '2026-11-15', 50.00, 'FINALIZADA'),
  (2, 2, '2026-11-18', '2026-11-21',  0.00, 'ACTIVA'),
  (3, 3, '2026-12-10', '2026-12-14', 20.00, 'RESERVADA');

INSERT INTO detalle_renta
  (id_renta, id_pieza, precio_unitario_historico, condicion_devolucion)
VALUES
  (1, 1, 280.00, 'BUENA'),
  (1, 2, 280.00, 'REQUIERE_LAVADO'),
  (2, 3, 400.00, 'PENDIENTE'),
  (2, 5, 300.00, 'PENDIENTE'),
  (3, 7, 100.00, 'PENDIENTE'),
  (3, 8, 100.00, 'PENDIENTE');

INSERT INTO pagos
  (id_pago, id_renta, monto, fecha_pago, metodo_pago, referencia_unica)
VALUES
  (1, 1, 250.00, '2026-11-10 10:00:00', 'EFECTIVO',      'ANTICIPO-001'),
  (2, 1, 260.00, '2026-11-15 16:30:00', 'TRANSFERENCIA', 'SPEI-001'),
  (3, 2, 350.00, '2026-11-18 11:15:00', 'TARJETA',       'TPV-002'),
  (4, 3,  80.00, '2026-12-04 12:00:00', 'EFECTIVO',      NULL);
