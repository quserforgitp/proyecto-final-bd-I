<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST', 'PUT', 'PATCH']);

try {
    $pdo = get_pdo();

    if ($method === 'GET') {
        $onlyActive = isset($_GET['activo']) ? (int)$_GET['activo'] : null;
        if ($onlyActive !== null) {
            $stmt = $pdo->prepare(
                'SELECT id_categoria, nombre_categoria, activo
                 FROM categorias
                 WHERE activo = :activo
                 ORDER BY id_categoria ASC'
            );
            $stmt->execute([':activo' => $onlyActive]);
        } else {
            $stmt = $pdo->query(
                'SELECT id_categoria, nombre_categoria, activo
                 FROM categorias
                 ORDER BY id_categoria ASC'
            );
        }
        json_ok(['items' => $stmt->fetchAll()]);
    }

    $body = read_json_body();

    if ($method === 'POST') {
        $nombre = trim((string)($body['nombre_categoria'] ?? ''));
        if ($nombre === '') {
            json_error('El nombre de la categoría es obligatorio.', 422);
        }
        $stmt = $pdo->prepare(
            'INSERT INTO categorias (nombre_categoria, activo) VALUES (:nombre, 1)'
        );
        $stmt->execute([':nombre' => $nombre]);
        json_ok([
            'id_categoria' => (int)$pdo->lastInsertId(),
            'message' => 'Categoría creada correctamente.',
        ], 201);
    }

    if ($method === 'PUT') {
        $id = (int)($body['id_categoria'] ?? 0);
        $nombre = trim((string)($body['nombre_categoria'] ?? ''));
        if ($id <= 0 || $nombre === '') {
            json_error('Se requieren id_categoria y nombre_categoria válidos.', 422);
        }
        $stmt = $pdo->prepare(
            'UPDATE categorias SET nombre_categoria = :nombre WHERE id_categoria = :id'
        );
        $stmt->execute([':nombre' => $nombre, ':id' => $id]);
        json_ok(['message' => 'Categoría actualizada correctamente.']);
    }

    // PATCH: borrado lógico activo = 0/1
    $id = (int)($body['id_categoria'] ?? 0);
    if ($id <= 0 || !array_key_exists('activo', $body)) {
        json_error('Se requieren id_categoria y activo (0 o 1).', 422);
    }
    $activo = ((int)$body['activo']) ? 1 : 0;
    $stmt = $pdo->prepare(
        'UPDATE categorias SET activo = :activo WHERE id_categoria = :id'
    );
    $stmt->execute([':activo' => $activo, ':id' => $id]);
    json_ok([
        'message' => $activo ? 'Categoría reactivada.' : 'Categoría desactivada (borrado lógico).',
    ]);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
