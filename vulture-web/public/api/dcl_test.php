<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST']);

$probes = [
    'select_clientes' => [
        'title' => 'Leer tabla clientes (datos personales)',
        'target' => 'SELECT id_cliente, nombre_cliente, telefono FROM clientes LIMIT 3',
        'expected' => 'Permitido a admin y empleado. Bloqueado a cliente (1142).',
        'mutates' => false,
    ],
    'select_auditoria_pagos' => [
        'title' => 'Consultar vista vw_subesquema_auditoria_pagos',
        'target' => 'SELECT id_pago, monto, metodo_pago FROM vw_subesquema_auditoria_pagos LIMIT 3',
        'expected' => 'Permitido solo a admin. Bloqueado a empleado y cliente (1142).',
        'mutates' => false,
    ],
    'select_resumen_rentas' => [
        'title' => 'Consultar vista financiera vw_resumen_rentas',
        'target' => 'SELECT id_renta, importe_final, saldo_pendiente FROM vw_resumen_rentas LIMIT 3',
        'expected' => 'Permitido a admin y empleado. Bloqueado a cliente (1142).',
        'mutates' => false,
    ],
    'update_precio_sku' => [
        'title' => 'Modificar tarifa en skus (precio_renta_actual)',
        'target' => 'UPDATE skus SET precio_renta_actual = precio_renta_actual WHERE id_sku = 1',
        'expected' => 'Permitido solo a admin. Bloqueado a empleado y cliente (1142).',
        'mutates' => true,
    ],
    'update_descuento_renta' => [
        'title' => 'Modificar columna descuento en rentas (UPDATE granular)',
        'target' => 'UPDATE rentas SET descuento = descuento WHERE id_renta = 1',
        'expected' => 'Permitido solo a admin. Bloqueado a empleado por privilegio de columna (1143) y a cliente (1142).',
        'mutates' => true,
    ],
    'insert_categoria' => [
        'title' => 'Insertar nueva categoría en catálogo maestro',
        'target' => "INSERT INTO categorias (nombre_categoria, activo) VALUES ('__TEST_DCL_TEMP__', 1)",
        'expected' => 'Permitido solo a admin. Bloqueado a empleado y cliente (1142).',
        'mutates' => true,
    ],
    'delete_cliente' => [
        'title' => 'Ejecutar DELETE físico sobre clientes',
        'target' => 'DELETE FROM clientes WHERE id_cliente = -999',
        'expected' => 'Permitido solo a admin. Bloqueado a empleado y cliente (1142).',
        'mutates' => true,
    ],
    'update_estado_pieza' => [
        'title' => 'Actualizar columna estado_fisico en piezas_fisicas',
        'target' => 'UPDATE piezas_fisicas SET estado_fisico = estado_fisico WHERE id_pieza = 1',
        'expected' => 'Permitido a admin y empleado (UPDATE granular). Bloqueado a cliente (1142).',
        'mutates' => true,
    ],
];

if ($method === 'GET') {
    $list = [];
    foreach ($probes as $key => $meta) {
        $list[] = [
            'id' => $key,
            'title' => $meta['title'],
            'sql' => $meta['target'],
            'expected' => $meta['expected'],
        ];
    }
    json_ok(['probes' => $list]);
}

$body = read_json_body();
$probeId = trim((string)($body['probe'] ?? ''));

if (!isset($probes[$probeId])) {
    json_error('Prueba DCL desconocida.', 400);
}

$probe = $probes[$probeId];

try {
    $pdo = get_pdo();
    $currentUser = (string)$pdo->query('SELECT CURRENT_USER()')->fetchColumn();

    if ($probe['mutates']) {
        $pdo->beginTransaction();
    }

    try {
        $stmt = $pdo->prepare($probe['target']);
        $stmt->execute();
        $rowCount = $stmt->rowCount();
        $sample = $probe['mutates'] ? null : $stmt->fetchAll();

        if ($probe['mutates'] && $pdo->inTransaction()) {
            $pdo->rollBack();
        }

        json_ok([
            'probe' => $probeId,
            'title' => $probe['title'],
            'sql' => $probe['target'],
            'mysql_user' => $currentUser,
            'allowed' => true,
            'message' => $probe['mutates']
                ? 'PERMITIDO por MySQL (transacción revertida con ROLLBACK para no alterar datos).'
                : sprintf('PERMITIDO por MySQL (%d fila(s) devueltas).', count($sample ?? [])),
            'row_count' => $rowCount,
            'sample' => $sample,
        ]);
    } catch (PDOException $e) {
        if ($probe['mutates'] && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        $sqlState = (string)($e->errorInfo[0] ?? $e->getCode());
        $mysqlCode = (int)($e->errorInfo[1] ?? 0);
        $rawMessage = (string)($e->errorInfo[2] ?? $e->getMessage());

        json_ok([
            'probe' => $probeId,
            'title' => $probe['title'],
            'sql' => $probe['target'],
            'mysql_user' => $currentUser,
            'allowed' => false,
            'sql_state' => $sqlState,
            'mysql_code' => $mysqlCode,
            'mysql_message' => $rawMessage,
            'message' => sprintf('BLOQUEADO por MySQL [%s / %d]: %s', $sqlState, $mysqlCode, $rawMessage),
        ]);
    }
} catch (PDOException $e) {
    handle_pdo_exception($e);
}
