<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST', 'PUT', 'PATCH']);

const VALID_GENEROS = ['FEMENINO', 'MASCULINO', 'UNISEX'];

try {
    $pdo = get_pdo();

    if ($method === 'GET') {
        $stmt = $pdo->query(
            'SELECT s.id_sku, s.id_categoria, c.nombre_categoria, s.codigo_sku, s.nombre_sku,
                    s.region_cultural, s.genero, s.talla, s.precio_renta_actual, s.activo
             FROM skus s
             INNER JOIN categorias c ON c.id_categoria = s.id_categoria
             ORDER BY s.id_sku ASC'
        );
        json_ok(['items' => $stmt->fetchAll()]);
    }

    $body = read_json_body();

    if ($method === 'POST') {
        $idCategoria = (int)($body['id_categoria'] ?? 0);
        $codigo = strtoupper(trim((string)($body['codigo_sku'] ?? '')));
        $nombre = trim((string)($body['nombre_sku'] ?? ''));
        $region = trim((string)($body['region_cultural'] ?? ''));
        $genero = strtoupper(trim((string)($body['genero'] ?? 'UNISEX')));
        $talla = trim((string)($body['talla'] ?? ''));
        $precio = (float)($body['precio_renta_actual'] ?? 0);

        if ($idCategoria <= 0 || $codigo === '' || $nombre === '' || $region === '' || $talla === '') {
            json_error('Todos los campos del SKU son obligatorios.', 422);
        }
        if (!in_array($genero, VALID_GENEROS, true)) {
            json_error('Género inválido. Use FEMENINO, MASCULINO o UNISEX.', 422);
        }
        if ($precio <= 0) {
            json_error('El precio de renta debe ser mayor a 0.', 422);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO skus (id_categoria, codigo_sku, nombre_sku, region_cultural, genero, talla, precio_renta_actual, activo)
             VALUES (:id_categoria, :codigo_sku, :nombre_sku, :region_cultural, :genero, :talla, :precio, 1)'
        );
        $stmt->execute([
            ':id_categoria' => $idCategoria,
            ':codigo_sku' => $codigo,
            ':nombre_sku' => $nombre,
            ':region_cultural' => $region,
            ':genero' => $genero,
            ':talla' => $talla,
            ':precio' => $precio,
        ]);
        json_ok([
            'id_sku' => (int)$pdo->lastInsertId(),
            'message' => 'SKU creado correctamente.',
        ], 201);
    }

    if ($method === 'PUT') {
        $idSku = (int)($body['id_sku'] ?? 0);
        $idCategoria = (int)($body['id_categoria'] ?? 0);
        $codigo = strtoupper(trim((string)($body['codigo_sku'] ?? '')));
        $nombre = trim((string)($body['nombre_sku'] ?? ''));
        $region = trim((string)($body['region_cultural'] ?? ''));
        $genero = strtoupper(trim((string)($body['genero'] ?? 'UNISEX')));
        $talla = trim((string)($body['talla'] ?? ''));
        $precio = (float)($body['precio_renta_actual'] ?? 0);

        if ($idSku <= 0 || $idCategoria <= 0 || $codigo === '' || $nombre === '' || $region === '' || $talla === '') {
            json_error('Todos los campos del SKU son obligatorios para actualizar.', 422);
        }
        if (!in_array($genero, VALID_GENEROS, true)) {
            json_error('Género inválido.', 422);
        }
        if ($precio <= 0) {
            json_error('El precio de renta debe ser mayor a 0.', 422);
        }

        $stmt = $pdo->prepare(
            'UPDATE skus
             SET id_categoria = :id_categoria,
                 codigo_sku = :codigo_sku,
                 nombre_sku = :nombre_sku,
                 region_cultural = :region_cultural,
                 genero = :genero,
                 talla = :talla,
                 precio_renta_actual = :precio
             WHERE id_sku = :id_sku'
        );
        $stmt->execute([
            ':id_categoria' => $idCategoria,
            ':codigo_sku' => $codigo,
            ':nombre_sku' => $nombre,
            ':region_cultural' => $region,
            ':genero' => $genero,
            ':talla' => $talla,
            ':precio' => $precio,
            ':id_sku' => $idSku,
        ]);
        json_ok(['message' => 'SKU actualizado correctamente.']);
    }

    // PATCH: borrado lógico activo=0/1
    $idSku = (int)($body['id_sku'] ?? 0);
    if ($idSku <= 0 || !array_key_exists('activo', $body)) {
        json_error('Se requieren id_sku y activo (0 o 1).', 422);
    }
    $activo = ((int)$body['activo']) ? 1 : 0;
    $stmt = $pdo->prepare('UPDATE skus SET activo = :activo WHERE id_sku = :id_sku');
    $stmt->execute([':activo' => $activo, ':id_sku' => $idSku]);
    json_ok([
        'message' => $activo ? 'SKU reactivado.' : 'SKU desactivado (borrado lógico).',
    ]);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
