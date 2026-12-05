<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

require_method(['GET']);

try {
    $pdo = get_pdo();

    // 1. Resumen financiero en tiempo real desde vw_resumen_rentas
    $stmtResumen = $pdo->query(
        'SELECT id_renta, id_cliente, nombre_cliente, fecha_inicio, fecha_fin_estimada,
                estatus_renta, total_piezas, importe_total, descuento,
                importe_final, total_pagado, saldo_pendiente
         FROM vw_resumen_rentas
         ORDER BY id_renta DESC'
    );
    $resumenRentas = $stmtResumen->fetchAll();

    // 2. Operación de mostrador (subesquema operativo: RESERVADA y ACTIVA)
    $stmtMostrador = $pdo->query(
        'SELECT id_renta, estatus_renta, fecha_inicio, fecha_fin_estimada,
                nombre_cliente, telefono, numero_serie, nombre_sku, talla, condicion_devolucion
         FROM vw_subesquema_operacion_mostrador
         ORDER BY fecha_inicio ASC, id_renta ASC'
    );
    $operacionMostrador = $stmtMostrador->fetchAll();

    // 3. KPIs calculados sobre vw_resumen_rentas + inventario operativo
    $kpis = [
        'total_rentas' => count($resumenRentas),
        'rentas_activas' => 0,
        'rentas_reservadas' => 0,
        'rentas_finalizadas' => 0,
        'ingresos_facturados' => 0.0,
        'total_cobrado' => 0.0,
        'saldo_pendiente_total' => 0.0,
        'piezas_disponibles' => 0,
        'piezas_mantenimiento' => 0,
    ];

    foreach ($resumenRentas as $r) {
        $estatus = (string)$r['estatus_renta'];
        if ($estatus === 'ACTIVA') {
            $kpis['rentas_activas']++;
        } elseif ($estatus === 'RESERVADA') {
            $kpis['rentas_reservadas']++;
        } elseif ($estatus === 'FINALIZADA') {
            $kpis['rentas_finalizadas']++;
        }
        if ($estatus !== 'CANCELADA') {
            $kpis['ingresos_facturados'] += (float)$r['importe_final'];
            $kpis['total_cobrado'] += (float)$r['total_pagado'];
            $kpis['saldo_pendiente_total'] += (float)$r['saldo_pendiente'];
        }
    }

    // Conteo de piezas desde vw_subesquema_inventario_operativo (permitida a admin y empleado)
    $stmtInv = $pdo->query(
        "SELECT estado_fisico, COUNT(*) AS total
         FROM vw_subesquema_inventario_operativo
         GROUP BY estado_fisico"
    );
    foreach ($stmtInv->fetchAll() as $row) {
        if ($row['estado_fisico'] === 'DISPONIBLE') {
            $kpis['piezas_disponibles'] = (int)$row['total'];
        } elseif ($row['estado_fisico'] === 'MANTENIMIENTO') {
            $kpis['piezas_mantenimiento'] = (int)$row['total'];
        }
    }

    $kpis['ingresos_facturados'] = round($kpis['ingresos_facturados'], 2);
    $kpis['total_cobrado'] = round($kpis['total_cobrado'], 2);
    $kpis['saldo_pendiente_total'] = round($kpis['saldo_pendiente_total'], 2);

    json_ok([
        'kpis' => $kpis,
        'resumen_rentas' => $resumenRentas,
        'operacion_mostrador' => $operacionMostrador,
    ]);
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
