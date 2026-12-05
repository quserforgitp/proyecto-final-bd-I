<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/db.php';

$method = require_method(['GET', 'POST']);

if ($method === 'POST') {
    $body = read_json_body();
    $newRole = trim((string)($body['role'] ?? ''));
    set_active_role($newRole);
}

$role = get_active_role();
$roleMeta = VULTURE_ROLES[$role];
$dbStatus = [
    'connected' => false,
    'current_user' => null,
    'database' => null,
    'error' => null,
];

try {
    $pdo = get_pdo($role);
    $stmt = $pdo->query('SELECT CURRENT_USER() AS mysql_user, DATABASE() AS db_name');
    $row = $stmt->fetch();
    $dbStatus['connected'] = true;
    $dbStatus['current_user'] = $row['mysql_user'] ?? $roleMeta['mysql_user'];
    $dbStatus['database'] = $row['db_name'] ?? 'vulture_final';
} catch (PDOException $e) {
    $dbStatus['connected'] = false;
    $dbStatus['error'] = $e->getMessage();
}

json_ok([
    'role' => $role,
    'label' => $roleMeta['label'],
    'mysql_user' => $roleMeta['mysql_user'],
    'description' => $roleMeta['description'],
    'capabilities' => get_role_capabilities($role),
    'db' => $dbStatus,
    'available_roles' => array_map(
        static fn(string $key, array $meta): array => [
            'role' => $key,
            'label' => $meta['label'],
            'mysql_user' => $meta['mysql_user'],
            'description' => $meta['description'],
        ],
        array_keys(VULTURE_ROLES),
        VULTURE_ROLES
    ),
]);
