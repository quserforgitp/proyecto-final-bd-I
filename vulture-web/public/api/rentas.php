<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST', 'PATCH']);

const VALID_ESTATUS_RENTA = ['RESERVADA', 'ACTIVA', 'FINALIZADA', 'CANCELADA'];
const VALID_CONDICIONES = ['PENDIENTE', 'BUENA', 'REQUIERE_LAVADO', 'DANADA', 'PERDIDA'];

try {
    $pdo = get_pdo();

    if ($method === 'GET') {
        $idRenta = isset($_GET['id_renta']) ? (int)$_GET['id_renta'] : 0;

        if ($idRenta > 0) {
            $stmtHead = $pdo->prepare(
                'SELECT id_renta, id_cliente, nombre_cliente, fecha_inicio, fecha_fin_estimada,
                        estatus_renta, total_piezas, importe_total, descuento,
                        importe_final, total_pagado, saldo_pendiente
                 FROM vw_resumen_rentas
                 WHERE id_renta = :id_renta'
            );
            $stmtHead->execute([':id_renta' => $idRenta]);
            $renta = $stmtHead->fetch();
            if (!$renta) {
                json_error('Renta no encontrada.', 404);
            }

            $stmtDet = $pdo->prepare(
                'SELECT dr.id_renta, dr.id_pieza, dr.precio_unitario_historico, dr.condicion_devolucion,
                        pf.numero_serie, pf.estado_fisico, s.codigo_sku, s.nombre_sku, s.talla
                 FROM detalle_renta dr
                 INNER JOIN piezas_fisicas pf ON pf.id_pieza = dr.id_pieza
                 INNER JOIN skus s ON s.id_sku = pf.id_sku
                 WHERE dr.id_renta = :id_renta
                 ORDER BY pf.numero_serie ASC'
            );
            $stmtDet->execute([':id_renta' => $idRenta]);

            $stmtPagos = $pdo->prepare(
                'SELECT id_pago, id_renta, monto, fecha_pago, metodo_pago, referencia_unica
                 FROM pagos
                 WHERE id_renta = :id_renta
                 ORDER BY fecha_pago DESC, id_pago DESC'
            );
            $stmtPagos->execute([':id_renta' => $idRenta]);

            json_ok([
                'renta' => $renta,
                'detalle' => $stmtDet->fetchAll(),
                'pagos' => $stmtPagos->fetchAll(),
            ]);
        }

        // Listado completo usando vw_resumen_rentas + detalle agrupado
        $stmtList = $pdo->query(
            'SELECT id_renta, id_cliente, nombre_cliente, fecha_inicio, fecha_fin_estimada,
                    estatus_renta, total_piezas, importe_total, descuento,
                    importe_final, total_pagado, saldo_pendiente
             FROM vw_resumen_rentas
             ORDER BY id_renta DESC'
        );
        $rentas = $stmtList->fetchAll();

        $stmtAllDet = $pdo->query(
            'SELECT dr.id_renta, dr.id_pieza, dr.precio_unitario_historico, dr.condicion_devolucion,
                    pf.numero_serie, s.nombre_sku, s.talla
             FROM detalle_renta dr
             INNER JOIN piezas_fisicas pf ON pf.id_pieza = dr.id_pieza
             INNER JOIN skus s ON s.id_sku = pf.id_sku
             ORDER BY dr.id_renta DESC, pf.numero_serie ASC'
        );
        $detByRenta = [];
        foreach ($stmtAllDet->fetchAll() as $d) {
            $detByRenta[(int)$d['id_renta']][] = $d;
        }
        foreach ($rentas as &$r) {
            $r['detalle'] = $detByRenta[(int)$r['id_renta']] ?? [];
        }
        unset($r);

        json_ok(['items' => $rentas]);
    }

    $body = read_json_body();

    if ($method === 'POST') {
        $idCliente = (int)($body['id_cliente'] ?? 0);
        $fechaInicio = trim((string)($body['fecha_inicio'] ?? ''));
        $fechaFin = trim((string)($body['fecha_fin_estimada'] ?? ''));
        $descuento = (float)($body['descuento'] ?? 0.0);
        $estatus = strtoupper(trim((string)($body['estatus_renta'] ?? 'RESERVADA')));
        $piezasIds = $body['piezas'] ?? [];

        if ($idCliente <= 0 || $fechaInicio === '' || $fechaFin === '') {
            json_error('Cliente, fecha de inicio y fecha fin estimada son obligatorios.', 422);
        }
        if (!in_array($estatus, ['RESERVADA', 'ACTIVA'], true)) {
            json_error('Al crear una renta, el estatus inicial debe ser RESERVADA o ACTIVA.', 422);
        }
        if ($descuento < 0) {
            json_error('El descuento no puede ser negativo.', 422);
        }
        if (!is_array($piezasIds) || count($piezasIds) === 0) {
            json_error('Debe seleccionar al menos una pieza física para la renta.', 422);
        }

        // El empleado no aplica descuentos desde mostrador
        if (get_active_role() === 'empleado') {
            $descuento = 0.0;
        }

        $uniquePiezas = array_values(array_unique(array_map('intval', $piezasIds)));
        $uniquePiezas = array_values(array_filter($uniquePiezas, static fn(int $id): bool => $id > 0));
        if (count($uniquePiezas) === 0) {
            json_error('Lista de piezas inválida.', 422);
        }

        $pdo->beginTransaction();
        try {
            $stmtRenta = $pdo->prepare(
                'INSERT INTO rentas (id_cliente, fecha_inicio, fecha_fin_estimada, descuento, estatus_renta)
                 VALUES (:id_cliente, :fecha_inicio, :fecha_fin, :descuento, :estatus)'
            );
            $stmtRenta->execute([
                ':id_cliente' => $idCliente,
                ':fecha_inicio' => $fechaInicio,
                ':fecha_fin' => $fechaFin,
                ':descuento' => $descuento,
                ':estatus' => $estatus,
            ]);
            $newIdRenta = (int)$pdo->lastInsertId();

            // Obtener precio_renta_actual de cada pieza para congelar precio_unitario_historico
            $stmtPrecio = $pdo->prepare(
                "SELECT pf.id_pieza, pf.estado_fisico, pf.activo, s.precio_renta_actual
                 FROM piezas_fisicas pf
                 INNER JOIN skus s ON s.id_sku = pf.id_sku
                 WHERE pf.id_pieza = :id_pieza"
            );
            $stmtInsertDet = $pdo->prepare(
                "INSERT INTO detalle_renta (id_renta, id_pieza, precio_unitario_historico, condicion_devolucion)
                 VALUES (:id_renta, :id_pieza, :precio, 'PENDIENTE')"
            );

            foreach ($uniquePiezas as $idPieza) {
                $stmtPrecio->execute([':id_pieza' => $idPieza]);
                $pieza = $stmtPrecio->fetch();
                if (!$pieza || (int)$pieza['activo'] !== 1 || $pieza['estado_fisico'] !== 'DISPONIBLE') {
                    throw new RuntimeException('La pieza ID ' . $idPieza . ' no está disponible para renta.');
                }

                $stmtInsertDet->execute([
                    ':id_renta' => $newIdRenta,
                    ':id_pieza' => $idPieza,
                    ':precio' => (float)$pieza['precio_renta_actual'],
                ]);
            }

            $pdo->commit();
            json_ok([
                'id_renta' => $newIdRenta,
                'message' => 'Renta #' . $newIdRenta . ' creada con ' . count($uniquePiezas) . ' pieza(s).',
            ], 201);
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            if ($txErr instanceof PDOException) {
                throw $txErr;
            }
            json_error($txErr->getMessage(), 422);
        }
    }

    // PATCH: estatus_renta, condicion_devolucion o descuento
    $action = trim((string)($body['action'] ?? ''));

    if ($action === 'estatus' || array_key_exists('estatus_renta', $body)) {
        $idRenta = (int)($body['id_renta'] ?? 0);
        $estatus = strtoupper(trim((string)($body['estatus_renta'] ?? '')));
        if ($idRenta <= 0 || !in_array($estatus, VALID_ESTATUS_RENTA, true)) {
            json_error('id_renta o estatus_renta inválido.', 422);
        }
        $stmt = $pdo->prepare(
            'UPDATE rentas SET estatus_renta = :estatus WHERE id_renta = :id_renta'
        );
        $stmt->execute([':estatus' => $estatus, ':id_renta' => $idRenta]);
        json_ok(['message' => 'Estatus de renta #' . $idRenta . ' actualizado a ' . $estatus . '.']);
    }

    if ($action === 'devolucion' || array_key_exists('condicion_devolucion', $body)) {
        $idRenta = (int)($body['id_renta'] ?? 0);
        $idPieza = (int)($body['id_pieza'] ?? 0);
        $condicion = strtoupper(trim((string)($body['condicion_devolucion'] ?? '')));
        if ($idRenta <= 0 || $idPieza <= 0 || !in_array($condicion, VALID_CONDICIONES, true)) {
            json_error('id_renta, id_pieza o condicion_devolucion inválidos.', 422);
        }
        $stmt = $pdo->prepare(
            'UPDATE detalle_renta
             SET condicion_devolucion = :condicion
             WHERE id_renta = :id_renta AND id_pieza = :id_pieza'
        );
        $stmt->execute([
            ':condicion' => $condicion,
            ':id_renta' => $idRenta,
            ':id_pieza' => $idPieza,
        ]);
        json_ok(['message' => 'Condición de devolución actualizada a ' . $condicion . '.']);
    }

    if ($action === 'descuento' || array_key_exists('descuento', $body)) {
        $idRenta = (int)($body['id_renta'] ?? 0);
        $descuento = (float)($body['descuento'] ?? -1);
        if ($idRenta <= 0 || $descuento < 0) {
            json_error('id_renta o descuento inválido.', 422);
        }
        $stmt = $pdo->prepare(
            'UPDATE rentas SET descuento = :descuento WHERE id_renta = :id_renta'
        );
        $stmt->execute([':descuento' => $descuento, ':id_renta' => $idRenta]);
        json_ok(['message' => 'Descuento actualizado correctamente.']);
    }

    json_error('Indique estatus_renta, condicion_devolucion o descuento.', 422);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
