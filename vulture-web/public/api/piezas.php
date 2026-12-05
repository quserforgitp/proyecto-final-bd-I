<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST', 'PUT', 'PATCH']);

const VALID_ESTADOS_FISICOS = ['DISPONIBLE', 'MANTENIMIENTO', 'PERDIDA', 'RETIRADA'];

try {
    $pdo = get_pdo();

    if ($method === 'GET') {
        $onlyAvailable = isset($_GET['disponibles']) && $_GET['disponibles'] === '1';
        if ($onlyAvailable) {
            // Piezas físicas activas, DISPONIBLES y no asignadas a una renta ACTIVA con devolución PENDIENTE
            $stmt = $pdo->query(
                "SELECT pf.id_pieza, pf.id_sku, pf.numero_serie, pf.estado_fisico, pf.activo,
                        s.codigo_sku, s.nombre_sku, s.talla, s.precio_renta_actual, c.nombre_categoria
                 FROM piezas_fisicas pf
                 INNER JOIN skus s ON s.id_sku = pf.id_sku
                 INNER JOIN categorias c ON c.id_categoria = s.id_categoria
                 WHERE pf.activo = 1
                   AND s.activo = 1
                   AND pf.estado_fisico = 'DISPONIBLE'
                   AND NOT EXISTS (
                     SELECT 1
                     FROM detalle_renta dr
                     INNER JOIN rentas r ON r.id_renta = dr.id_renta
                     WHERE dr.id_pieza = pf.id_pieza
                       AND r.estatus_renta = 'ACTIVA'
                       AND dr.condicion_devolucion = 'PENDIENTE'
                   )
                 ORDER BY c.nombre_categoria ASC, s.nombre_sku ASC, pf.numero_serie ASC"
            );
            json_ok(['items' => $stmt->fetchAll()]);
        }

        $stmt = $pdo->query(
            'SELECT pf.id_pieza, pf.id_sku, pf.numero_serie, pf.estado_fisico, pf.activo,
                    s.codigo_sku, s.nombre_sku, s.talla, s.precio_renta_actual, c.nombre_categoria
             FROM piezas_fisicas pf
             INNER JOIN skus s ON s.id_sku = pf.id_sku
             INNER JOIN categorias c ON c.id_categoria = s.id_categoria
             ORDER BY pf.id_pieza ASC'
        );
        json_ok(['items' => $stmt->fetchAll()]);
    }

    $body = read_json_body();

    if ($method === 'POST') {
        $idSku = (int)($body['id_sku'] ?? 0);
        $serie = strtoupper(trim((string)($body['numero_serie'] ?? '')));
        $estado = strtoupper(trim((string)($body['estado_fisico'] ?? 'DISPONIBLE')));

        if ($idSku <= 0 || $serie === '') {
            json_error('id_sku y numero_serie son obligatorios.', 422);
        }
        if (!in_array($estado, VALID_ESTADOS_FISICOS, true)) {
            json_error('Estado físico inválido.', 422);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO piezas_fisicas (id_sku, numero_serie, estado_fisico, activo)
             VALUES (:id_sku, :numero_serie, :estado_fisico, 1)'
        );
        $stmt->execute([
            ':id_sku' => $idSku,
            ':numero_serie' => $serie,
            ':estado_fisico' => $estado,
        ]);
        json_ok([
            'id_pieza' => (int)$pdo->lastInsertId(),
            'message' => 'Pieza física registrada correctamente.',
        ], 201);
    }

    if ($method === 'PUT') {
        $idPieza = (int)($body['id_pieza'] ?? 0);
        $idSku = (int)($body['id_sku'] ?? 0);
        $serie = strtoupper(trim((string)($body['numero_serie'] ?? '')));
        $estado = strtoupper(trim((string)($body['estado_fisico'] ?? 'DISPONIBLE')));

        if ($idPieza <= 0 || $idSku <= 0 || $serie === '') {
            json_error('id_pieza, id_sku y numero_serie son obligatorios.', 422);
        }
        if (!in_array($estado, VALID_ESTADOS_FISICOS, true)) {
            json_error('Estado físico inválido.', 422);
        }

        $stmt = $pdo->prepare(
            'UPDATE piezas_fisicas
             SET id_sku = :id_sku, numero_serie = :numero_serie, estado_fisico = :estado_fisico
             WHERE id_pieza = :id_pieza'
        );
        $stmt->execute([
            ':id_sku' => $idSku,
            ':numero_serie' => $serie,
            ':estado_fisico' => $estado,
            ':id_pieza' => $idPieza,
        ]);
        json_ok(['message' => 'Pieza física actualizada correctamente.']);
    }

    // PATCH: permite actualizar solo estado_fisico (compatible con GRANT UPDATE (estado_fisico) de empleado) o activo (solo admin)
    $idPieza = (int)($body['id_pieza'] ?? 0);
    if ($idPieza <= 0) {
        json_error('Se requiere id_pieza válido.', 422);
    }

    if (array_key_exists('estado_fisico', $body)) {
        $estado = strtoupper(trim((string)$body['estado_fisico']));
        if (!in_array($estado, VALID_ESTADOS_FISICOS, true)) {
            json_error('Estado físico inválido.', 422);
        }
        $stmt = $pdo->prepare(
            'UPDATE piezas_fisicas SET estado_fisico = :estado WHERE id_pieza = :id_pieza'
        );
        $stmt->execute([':estado' => $estado, ':id_pieza' => $idPieza]);
        json_ok(['message' => 'Estado físico actualizado a ' . $estado . '.']);
    }

    if (array_key_exists('activo', $body)) {
        $activo = ((int)$body['activo']) ? 1 : 0;
        $stmt = $pdo->prepare(
            'UPDATE piezas_fisicas SET activo = :activo WHERE id_pieza = :id_pieza'
        );
        $stmt->execute([':activo' => $activo, ':id_pieza' => $idPieza]);
        json_ok([
            'message' => $activo ? 'Pieza reactivada.' : 'Pieza desactivada (borrado lógico).',
        ]);
    }

    json_error('Debe enviar estado_fisico o activo.', 422);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
