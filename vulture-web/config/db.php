<?php
declare(strict_types=1);

/**
 * VULTURE - Configuración centralizada de base de datos, sesión por perfil MySQL
 * y utilidades REST JSON con manejo estructurado de errores SQL / DCL.
 */

if (session_status() === PHP_SESSION_NONE) {
    $savePath = session_save_path();
    if ($savePath === '' || !is_dir($savePath) || !is_writable($savePath)) {
        $fallbackDir = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'vulture_sessions';
        if (!is_dir($fallbackDir)) {
            @mkdir($fallbackDir, 0700, true);
        }
        session_save_path($fallbackDir);
    }
    session_start();
}

const VULTURE_ROLES = [
    'admin' => [
        'label' => 'Administrador',
        'mysql_user' => 'vulture_admin',
        'mysql_pass' => 'VultureAdm2026!',
        'description' => 'Control total (ALL PRIVILEGES) sobre vulture_final y auditoría financiera.',
    ],
    'empleado' => [
        'label' => 'Empleado (Mostrador)',
        'mysql_user' => 'vulture_empleado',
        'mysql_pass' => 'VultureEmp2026!',
        'description' => 'Operación de mostrador: rentas, pagos, clientes y UPDATE granular por columna.',
    ],
    'cliente' => [
        'label' => 'Cliente (Catálogo)',
        'mysql_user' => 'vulture_cliente',
        'mysql_pass' => 'VultureCli2026!',
        'description' => 'Solo lectura sobre vw_subesquema_catalogo_cliente.',
    ],
];

function get_active_role(): string
{
    $role = $_SESSION['db_role'] ?? 'admin';
    if (!isset(VULTURE_ROLES[$role])) {
        $role = 'admin';
        $_SESSION['db_role'] = $role;
    }
    return $role;
}

function set_active_role(string $role): string
{
    if (!isset(VULTURE_ROLES[$role])) {
        json_error('Perfil MySQL inválido. Use: admin, empleado o cliente.', 400);
    }
    $_SESSION['db_role'] = $role;
    return $role;
}

function get_role_capabilities(string $role): array
{
    switch ($role) {
        case 'admin':
            return [
                'views' => ['dashboard', 'catalogo', 'rentas', 'pagos', 'clientes', 'piezas', 'skus', 'categorias', 'dcl'],
                'default_view' => 'dashboard',
                'can_manage_categorias' => true,
                'can_manage_skus' => true,
                'can_create_piezas' => true,
                'can_edit_pieza_full' => true,
                'can_update_pieza_estado' => true,
                'can_create_clientes' => true,
                'can_edit_clientes' => true,
                'can_create_rentas' => true,
                'can_edit_descuento' => true,
                'can_update_renta_estatus' => true,
                'can_update_devolucion' => true,
                'can_create_pagos' => true,
                'can_view_auditoria_pagos' => true,
            ];
        case 'empleado':
            return [
                'views' => ['dashboard', 'catalogo', 'rentas', 'pagos', 'clientes', 'piezas', 'dcl'],
                'default_view' => 'dashboard',
                'can_manage_categorias' => false,
                'can_manage_skus' => false,
                'can_create_piezas' => false,
                'can_edit_pieza_full' => false,
                'can_update_pieza_estado' => true,
                'can_create_clientes' => true,
                'can_edit_clientes' => false,
                'can_create_rentas' => true,
                'can_edit_descuento' => false,
                'can_update_renta_estatus' => true,
                'can_update_devolucion' => true,
                'can_create_pagos' => true,
                'can_view_auditoria_pagos' => false,
            ];
        case 'cliente':
        default:
            return [
                'views' => ['catalogo', 'dcl'],
                'default_view' => 'catalogo',
                'can_manage_categorias' => false,
                'can_manage_skus' => false,
                'can_create_piezas' => false,
                'can_edit_pieza_full' => false,
                'can_update_pieza_estado' => false,
                'can_create_clientes' => false,
                'can_edit_clientes' => false,
                'can_create_rentas' => false,
                'can_edit_descuento' => false,
                'can_update_renta_estatus' => false,
                'can_update_devolucion' => false,
                'can_create_pagos' => false,
                'can_view_auditoria_pagos' => false,
            ];
    }
}

function get_db_config(string $role): array
{
    $roleCfg = VULTURE_ROLES[$role] ?? VULTURE_ROLES['admin'];
    $host = getenv('VULTURE_DB_HOST') ?: (getenv('DB_HOST') ?: '127.0.0.1');
    $port = getenv('VULTURE_DB_PORT') ?: (getenv('DB_PORT') ?: '3306');
    $name = getenv('VULTURE_DB_NAME') ?: (getenv('DB_NAME') ?: 'vulture_final');

    return [
        'host' => $host,
        'port' => $port,
        'name' => $name,
        'user' => $roleCfg['mysql_user'],
        'pass' => $roleCfg['mysql_pass'],
    ];
}

function get_pdo(?string $forceRole = null): PDO
{
    $role = $forceRole ?? get_active_role();
    $cfg = get_db_config($role);

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $cfg['host'],
        $cfg['port'],
        $cfg['name']
    );

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    return new PDO($dsn, $cfg['user'], $cfg['pass'], $options);
}

function init_api_headers(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        json_error('Cuerpo JSON inválido.', 400);
    }
    return $decoded;
}

function json_ok(array $payload = [], int $status = 200): never
{
    init_api_headers();
    http_response_code($status);
    echo json_encode(array_merge([
        'ok' => true,
        'role' => get_active_role(),
    ], $payload), JSON_UNESCAPED_UNICODE);
    exit;
}

function json_error(string $message, int $status = 400, array $extra = []): never
{
    init_api_headers();
    http_response_code($status);
    echo json_encode(array_merge([
        'ok' => false,
        'role' => get_active_role(),
        'error' => $message,
    ], $extra), JSON_UNESCAPED_UNICODE);
    exit;
}

function handle_pdo_exception(PDOException $e): never
{
    $sqlState = (string)($e->errorInfo[0] ?? $e->getCode());
    $mysqlCode = (int)($e->errorInfo[1] ?? 0);
    $rawMessage = (string)($e->errorInfo[2] ?? $e->getMessage());

    // Errores DCL (permisos denegados en MySQL)
    if (in_array($mysqlCode, [1142, 1143, 1044, 1045, 1227], true)) {
        json_error(
            sprintf('Permiso denegado por MySQL (%d): %s', $mysqlCode, $rawMessage),
            403,
            [
                'dcl_denied' => true,
                'sql_state' => $sqlState,
                'mysql_code' => $mysqlCode,
                'mysql_message' => $rawMessage,
            ]
        );
    }

    // Duplicado UNIQUE
    if ($mysqlCode === 1062) {
        json_error(
            'Registro duplicado: ya existe un valor único idéntico (' . $rawMessage . ').',
            409,
            [
                'sql_state' => $sqlState,
                'mysql_code' => $mysqlCode,
                'mysql_message' => $rawMessage,
            ]
        );
    }

    // Integridad referencial (FK)
    if (in_array($mysqlCode, [1451, 1452], true)) {
        json_error(
            'Violación de integridad referencial (llave foránea): ' . $rawMessage,
            409,
            [
                'sql_state' => $sqlState,
                'mysql_code' => $mysqlCode,
                'mysql_message' => $rawMessage,
            ]
        );
    }

    // Violación de CHECK constraint (MySQL 8.0)
    if ($mysqlCode === 3819) {
        json_error(
            'Restricción CHECK incumplida en MySQL: ' . $rawMessage,
            422,
            [
                'sql_state' => $sqlState,
                'mysql_code' => $mysqlCode,
                'mysql_message' => $rawMessage,
            ]
        );
    }

    // Error de conexión
    if ($mysqlCode === 2002 || str_starts_with($sqlState, 'HY000')) {
        json_error(
            'Error de conexión o motor MySQL: ' . $rawMessage,
            500,
            [
                'sql_state' => $sqlState,
                'mysql_code' => $mysqlCode,
                'mysql_message' => $rawMessage,
            ]
        );
    }

    json_error(
        'Error SQL (' . $mysqlCode . '): ' . $rawMessage,
        500,
        [
            'sql_state' => $sqlState,
            'mysql_code' => $mysqlCode,
            'mysql_message' => $rawMessage,
        ]
    );
}

function require_method(array $allowed): string
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (!in_array($method, $allowed, true)) {
        json_error('Método HTTP no permitido: ' . $method, 405);
    }
    return $method;
}
