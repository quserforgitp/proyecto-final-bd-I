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
                'SELECT id_cliente, nombre_cliente, telefono, correo, calle_numero, colonia, ciudad, activo
                 FROM clientes
                 WHERE activo = :activo
                 ORDER BY id_cliente ASC'
            );
            $stmt->execute([':activo' => $onlyActive]);
        } else {
            $stmt = $pdo->query(
                'SELECT id_cliente, nombre_cliente, telefono, correo, calle_numero, colonia, ciudad, activo
                 FROM clientes
                 ORDER BY id_cliente ASC'
            );
        }
        json_ok(['items' => $stmt->fetchAll()]);
    }

    $body = read_json_body();

    if ($method === 'POST') {
        $nombre = trim((string)($body['nombre_cliente'] ?? ''));
        $telefono = trim((string)($body['telefono'] ?? ''));
        $correo = strtolower(trim((string)($body['correo'] ?? '')));
        $calle = trim((string)($body['calle_numero'] ?? ''));
        $colonia = trim((string)($body['colonia'] ?? ''));
        $ciudad = trim((string)($body['ciudad'] ?? ''));

        if ($nombre === '' || $telefono === '' || $correo === '' || $calle === '' || $colonia === '' || $ciudad === '') {
            json_error('Todos los campos del cliente son obligatorios.', 422);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO clientes (nombre_cliente, telefono, correo, calle_numero, colonia, ciudad, activo)
             VALUES (:nombre, :telefono, :correo, :calle, :colonia, :ciudad, 1)'
        );
        $stmt->execute([
            ':nombre' => $nombre,
            ':telefono' => $telefono,
            ':correo' => $correo,
            ':calle' => $calle,
            ':colonia' => $colonia,
            ':ciudad' => $ciudad,
        ]);
        json_ok([
            'id_cliente' => (int)$pdo->lastInsertId(),
            'message' => 'Cliente registrado correctamente.',
        ], 201);
    }

    if ($method === 'PUT') {
        $id = (int)($body['id_cliente'] ?? 0);
        $nombre = trim((string)($body['nombre_cliente'] ?? ''));
        $telefono = trim((string)($body['telefono'] ?? ''));
        $correo = strtolower(trim((string)($body['correo'] ?? '')));
        $calle = trim((string)($body['calle_numero'] ?? ''));
        $colonia = trim((string)($body['colonia'] ?? ''));
        $ciudad = trim((string)($body['ciudad'] ?? ''));

        if ($id <= 0 || $nombre === '' || $telefono === '' || $correo === '' || $calle === '' || $colonia === '' || $ciudad === '') {
            json_error('Todos los campos del cliente son obligatorios para actualizar.', 422);
        }

        $stmt = $pdo->prepare(
            'UPDATE clientes
             SET nombre_cliente = :nombre,
                 telefono = :telefono,
                 correo = :correo,
                 calle_numero = :calle,
                 colonia = :colonia,
                 ciudad = :ciudad
             WHERE id_cliente = :id'
        );
        $stmt->execute([
            ':nombre' => $nombre,
            ':telefono' => $telefono,
            ':correo' => $correo,
            ':calle' => $calle,
            ':colonia' => $colonia,
            ':ciudad' => $ciudad,
            ':id' => $id,
        ]);
        json_ok(['message' => 'Cliente actualizado correctamente.']);
    }

    // PATCH: borrado lógico activo=0/1
    $id = (int)($body['id_cliente'] ?? 0);
    if ($id <= 0 || !array_key_exists('activo', $body)) {
        json_error('Se requieren id_cliente y activo (0 o 1).', 422);
    }
    $activo = ((int)$body['activo']) ? 1 : 0;
    $stmt = $pdo->prepare('UPDATE clientes SET activo = :activo WHERE id_cliente = :id');
    $stmt->execute([':activo' => $activo, ':id' => $id]);
    json_ok([
        'message' => $activo ? 'Cliente reactivado.' : 'Cliente desactivado (borrado lógico).',
    ]);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
