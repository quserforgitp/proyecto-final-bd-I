# VULTURE — Mini Sistema Web CRUD de Vestuario Folklórico

Aplicación web CRUD en **PHP 8+ (PDO)**, **HTML5 / CSS3** y **JavaScript Vanilla** (cero *build steps*), conectada directamente a la base de datos MySQL 8.0 **`vulture_final`** (esquema normalizado en 3FN con 7 tablas base, 5 vistas y 3 perfiles reales de Control de Acceso Discrecional DCL).

---

## 1. Requisitos previos
- **MySQL 8.0+** ejecutándose en `127.0.0.1:3306` (o `localhost`).
- **PHP 8.0+** con extensión `pdo_mysql` habilitada (`php -m | grep pdo_mysql`).

---

## 2. Cargar la base de datos y los perfiles DCL

Desde la carpeta raíz del proyecto (donde están `vulture_final.sql` y `vulture_subesquemas_dcl.sql`):

```bash
mysql -u root -p < vulture_final.sql
mysql -u root -p < vulture_subesquemas_dcl.sql
```

Esto crea:
- Base de datos `vulture_final` con 7 tablas base en 3FN y datos de prueba.
- Vista financiera `vw_resumen_rentas`.
- 4 subesquemas (Nivel Externo): `vw_subesquema_catalogo_cliente`, `vw_subesquema_operacion_mostrador`, `vw_subesquema_inventario_operativo` y `vw_subesquema_auditoria_pagos`.
- 3 cuentas MySQL con privilegios reales:
  - `vulture_admin` (`VultureAdm2026!`) — `ALL PRIVILEGES`
  - `vulture_empleado` (`VultureEmp2026!`) — Operación de mostrador + `UPDATE` granular por columna
  - `vulture_cliente` (`VultureCli2026!`) — `SELECT` exclusivo sobre `vw_subesquema_catalogo_cliente`

---

## 3. Levantar el servidor en Linux / WSL

```bash
cd vulture-web
php -S localhost:8000 -t public
```

Luego abre en tu navegador:
**http://localhost:8000**

### Variables de entorno opcionales
Por defecto `config/db.php` usa `127.0.0.1`, puerto `3306` y base `vulture_final`. Si tu entorno requiere socket Unix (`localhost`) u otro puerto, puedes sobrescribirlo al iniciar PHP:

```bash
VULTURE_DB_HOST=localhost VULTURE_DB_PORT=3306 php -S localhost:8000 -t public
```

---

## 4. Cómo demostrar el proyecto en vivo

1. **Cambio de Perfil MySQL (Selector superior derecho):**
   - **Administrador (`vulture_admin`):** Acceso total a los 7 catálogos/módulos, vista financiera `vw_resumen_rentas` y `vw_subesquema_auditoria_pagos`.
   - **Empleado (`vulture_empleado`):** Oculta Categorías y SKUs; permite registrar clientes, crear rentas (sin descuento), registrar pagos y actualizar únicamente `estado_fisico`, `estatus_renta` y `condicion_devolucion`.
   - **Cliente (`vulture_cliente`):** Muestra únicamente el **Catálogo Público** (`vw_subesquema_catalogo_cliente`) y el panel de **Pruebas DCL**.
2. **Pruebas DCL en Vivo (pestaña `Pruebas DCL en Vivo`):**
   - Disponible en los 3 perfiles.
   - Permite disparar sentencias SQL reales (como `UPDATE skus SET precio_renta_actual...`, `UPDATE rentas SET descuento...`, `DELETE FROM clientes...`, `SELECT ... FROM vw_subesquema_auditoria_pagos`) y observar en vivo el código exacto de bloqueo de MySQL (**1142** / **1143**).
   - Cuando una prueba de escritura es permitida (por ejemplo con `vulture_admin`), el backend la ejecuta dentro de una transacción con `ROLLBACK` automático para no alterar tus datos.

---

## 5. Estructura de carpetas

```text
vulture-web/
├── config/
│   └── db.php
├── public/
│   ├── index.html
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   └── app.js
│   └── api/
│       ├── session.php
│       ├── dashboard.php
│       ├── catalogo_cliente.php
│       ├── categorias.php
│       ├── skus.php
│       ├── piezas.php
│       ├── clientes.php
│       ├── rentas.php
│       ├── pagos.php
│       └── dcl_test.php
└── README.md
```
