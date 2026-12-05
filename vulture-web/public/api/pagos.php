<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST']);

const VALID_METODOS_PAGO = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'];

try {
    $pdo = get_pdo();

    if ($method === 'GET') {
        $idRenta = isset($_GET['id_renta']) ? (int)$_GET['id_renta'] : 0;

        if ($idRenta > 0) {
            $stmt = $pdo->prepare(
                'SELECT p.id_pago, p.fecha_pago, p.id_renta, cl.nombre_cliente, r.estatus_renta,
                        p.metodo_pago, p.monto, p.referencia_unica
                 FROM pagos p
                 INNER JOIN rentas r ON r.id_renta = p.id_renta
                 INNER JOIN clientes cl ON cl.id_cliente = r.id_cliente
                 WHERE p.id_renta = :id_renta
                 ORDER BY p.fecha_pago DESC, p.id_pago DESC'
            );
            $stmt->execute([':id_renta' => $idRenta]);
            json_ok(['source' => 'pagos (por renta)', 'items' => $stmt->fetchAll()]);
        }

        // Si el perfil es admin, consume directamente la vista de auditoría vw_subesquema_auditoria_pagos.
        // Si es empleado, consulta sus tablas permitidas (pagos + rentas + clientes).
        if (get_active_role() === 'admin') {
            $stmt = $pdo->query(
                'SELECT id_pago, fecha_pago, id_renta, nombre_cliente, estatus_renta,
                        metodo_pago, monto, referencia_unica
                 FROM vw_subesquema_auditoria_pagos
                 ORDER BY fecha_pago DESC, id_pago DESC'
            );
            json_ok(['source' => 'vw_subesquema_auditoria_pagos', 'items' => $stmt->fetchAll()]);
        }

        $stmt = $pdo->query(
            'SELECT p.id_pago, p.fecha_pago, p.id_renta, cl.nombre_cliente, r.estatus_renta,
                    p.metodo_pago, p.monto, p.referencia_unica
             FROM pagos p
             INNER JOIN rentas r ON r.id_renta = p.id_renta
             INNER JOIN clientes cl ON cl.id_cliente = r.id_cliente
             ORDER BY p.fecha_pago DESC, p.id_pago DESC'
        );
        json_ok(['source' => 'pagos (operación mostrador)', 'items' => $stmt->fetchAll()]);
    }

    // POST: registrar abono o liquidación
    $body = read_json_body();
    $idRenta = (int)($body['id_renta'] ?? 0);
    $monto = (float)($body['monto'] ?? 0);
    $metodo = strtoupper(trim((string)($body['metodo_pago'] ?? '')));
    $referencia = trim((string)($body['referencia_unica'] ?? ''));
    $referencia = $referencia === '' ? null : $referencia;

    if ($idRenta <= 0) {
        json_error('Seleccione una renta válida.', 422);
    }
    if ($monto <= 0) {
        json_error('El monto del pago debe ser mayor a 0.', 422);
    }
    if (!in_array($metodo, VALID_METODOS_PAGO, true)) {
        json_error('Método de pago inválido. Use EFECTIVO, TRANSFERENCIA o TARJETA.', 422);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO pagos (id_renta, monto, metodo_pago, referencia_unica)
         VALUES (:id_renta, :monto, :metodo, :referencia)'
    );
    $stmt->execute([
        ':id_renta' => $idRenta,
        ':monto' => $monto,
        ':metodo' => $metodo,
        ':referencia' => $referencia,
    ]);

    json_ok([
        'id_pago' => (int)$pdo->lastInsertId(),
        'message' => 'Pago registrado correctamente.',
    ], 201);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
