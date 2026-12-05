<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

require_method(['GET']);

$search = trim((string)($_GET['q'] ?? ''));
$categoria = trim((string)($_GET['categoria'] ?? ''));
$genero = trim((string)($_GET['genero'] ?? ''));

try {
    $pdo = get_pdo();
    $where = [];
    $params = [];

    if ($search !== '') {
        $where[] = '(nombre_sku LIKE :q1 OR codigo_sku LIKE :q2 OR region_cultural LIKE :q3)';
        $like = '%' . $search . '%';
        $params[':q1'] = $like;
        $params[':q2'] = $like;
        $params[':q3'] = $like;
    }
    if ($categoria !== '') {
        $where[] = 'nombre_categoria = :categoria';
        $params[':categoria'] = $categoria;
    }
    if ($genero !== '') {
        $where[] = 'genero = :genero';
        $params[':genero'] = $genero;
    }

    $whereSql = $where ? (' WHERE ' . implode(' AND ', $where)) : '';

    $source = 'vw_subesquema_catalogo_cliente';
    try {
        $sql = 'SELECT id_sku, codigo_sku, nombre_sku, nombre_categoria, region_cultural,
                       genero, talla, precio_renta_actual, unidades_disponibles
                FROM vw_subesquema_catalogo_cliente' . $whereSql . '
                ORDER BY nombre_categoria ASC, nombre_sku ASC';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $items = $stmt->fetchAll();
    } catch (PDOException $viewErr) {
        // vulture_empleado no tiene GRANT sobre vw_subesquema_catalogo_cliente pero sí SELECT en tablas base
        if ((int)($viewErr->errorInfo[1] ?? 0) === 1142 && get_active_role() === 'empleado') {
            $source = 'tablas_base (equivalente a vw_subesquema_catalogo_cliente)';
            $baseSql = "SELECT * FROM (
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
                INNER JOIN categorias c ON c.id_categoria = s.id_categoria
                LEFT JOIN piezas_fisicas pf
                  ON pf.id_sku = s.id_sku
                 AND pf.activo = 1
                 AND pf.estado_fisico = 'DISPONIBLE'
                 AND NOT EXISTS (
                   SELECT 1
                   FROM detalle_renta dr
                   INNER JOIN rentas r ON r.id_renta = dr.id_renta
                   WHERE dr.id_pieza = pf.id_pieza
                     AND r.estatus_renta = 'ACTIVA'
                     AND dr.condicion_devolucion = 'PENDIENTE'
                 )
                WHERE s.activo = 1 AND c.activo = 1
                GROUP BY s.id_sku, s.codigo_sku, s.nombre_sku, c.nombre_categoria,
                         s.region_cultural, s.genero, s.talla, s.precio_renta_actual
            ) AS cat" . $whereSql . ' ORDER BY nombre_categoria ASC, nombre_sku ASC';
            $stmt = $pdo->prepare($baseSql);
            $stmt->execute($params);
            $items = $stmt->fetchAll();
        } else {
            throw $viewErr;
        }
    }

    json_ok([
        'source' => $source,
        'items' => $items,
    ]);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
