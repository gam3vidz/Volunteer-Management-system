<?php
declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);
session_start();
header('Content-Type: application/json');

require __DIR__ . '/db.php';

function jsonResponse(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($payload);
    exit;
}

try {
    $pdo = db();
} catch (Throwable $e) {
    error_log($e);
    jsonResponse(['error' => 'Database connection failed. Check api/config.php and your MySQL database.'], 500);
}

function requireUser(): int
{
    $userId = $_SESSION['user_id'] ?? null;
    if (!$userId) {
        jsonResponse(['error' => 'Not logged in.'], 401);
    }

    return (int)$userId;
}

function requireRole(PDO $pdo, array $allowedRoles, array $allowedRanks = []): array
{
    $userId = requireUser();
    $stmt = $pdo->prepare("SELECT id, role, rank, status, blacklisted FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (
        !$user ||
        $user['status'] !== 'approved' ||
        (int)($user['blacklisted'] ?? 0) === 1 ||
        (!in_array($user['role'], $allowedRoles, true) && !in_array($user['rank'], $allowedRanks, true))
    ) {
        jsonResponse(['error' => 'You do not have permission to perform this action.'], 403);
    }

    return $user;
}

function getAppState($pdo, $userId = null) {
    $currentUser = null;

    $stmt = $pdo->query("SELECT * FROM shifts");
    $shifts = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $stmt = $pdo->query("SELECT * FROM users");
    $users = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $stmt = $pdo->query("SELECT * FROM user_shifts");
    $assignments = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $userShifts = [];
    foreach ($assignments as $row) {
        $userShifts[$row['user_id']][] = $row['shift_id'];
    }

    foreach ($users as &$user) {
        unset($user['password_hash']); 
        $user['shiftIds'] = $userShifts[$user['id']] ?? [];
        $user['blacklisted'] = (bool)($user['blacklisted'] ?? false);
        $user['clockedIn'] = (bool)($user['clocked_in'] ?? false);
        $user['clockedAt'] = $user['clocked_at'] ?? "";
        $user['wedLoadout'] = (bool)($user['wed_loadout'] ?? false);
        $user['sunLoadout'] = (bool)($user['sun_loadout'] ?? false);
        $user['appliedDepartment'] = $user['applied_department'] ?? ($user['appliedDepartment'] ?? '');
        $user['datesAvailable'] = $user['dates_available'] ?? ($user['datesAvailable'] ?? '');
        $user['hotelNeeded'] = $user['hotel_needed'] ?? ($user['hotelNeeded'] ?? 'No');
        
        if ($userId && $user['id'] == $userId) {
            $currentUser = $user;
        }
    }

    return [
        'user' => $currentUser,
        'volunteers' => $users,
        'shifts' => $shifts
    ];
}

$action = $_GET['action'] ?? '';
$rawInput = file_get_contents('php://input') ?: '';
$input = $rawInput === '' ? [] : json_decode($rawInput, true);
if (!is_array($input)) {
    jsonResponse(['error' => 'Invalid request data.'], 400);
}

try {
    switch ($action) {
        case 'session':
            $userId = $_SESSION['user_id'] ?? null;
            echo json_encode(getAppState($pdo, $userId));
            break;

        case 'login':
            $email = trim(strtolower($input['email'] ?? ''));
            $password = $input['password'] ?? '';

            $stmt = $pdo->prepare("SELECT id, password_hash, status, blacklisted FROM users WHERE email = ?");
            $stmt->execute([$email]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$user || !password_verify($password, $user['password_hash'])) {
                throw new Exception("Email and password do not match.");
            }
            if ($user['status'] === 'pending') {
                throw new Exception("Your application is still pending approval.");
            }
            if ($user['status'] === 'denied' || $user['blacklisted']) {
                throw new Exception("Account access has been revoked or denied.");
            }

            $_SESSION['user_id'] = $user['id'];
            echo json_encode(getAppState($pdo, $user['id']));
            break;

        case 'logout':
            session_destroy();
            echo json_encode(['success' => true]);
            break;

        case 'apply': // <--- NEW ROUTE FOR APPLICATIONS
            $name = trim($input['name'] ?? '');
            $email = trim(strtolower($input['email'] ?? ''));
            $password = $input['password'] ?? '';
            $discord = trim($input['discord'] ?? '');
            $appliedDept = trim($input['appliedDepartment'] ?? '');
            $dates = trim($input['datesAvailable'] ?? '');
            $hotel = ($input['hotelNeeded'] ?? 'No') === 'Yes' ? 'Yes' : 'No';
            $wed = !empty($input['wedLoadout']) ? 1 : 0;
            $sun = !empty($input['sunLoadout']) ? 1 : 0;

            if (!$name || !$email || !$password) throw new Exception("Name, email, and password required.");

            $stmt = $pdo->prepare("SELECT id FROM users WHERE email = ?");
            $stmt->execute([$email]);
            if ($stmt->fetch()) throw new Exception("An account already exists for that email.");

            $hashed = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare("
                INSERT INTO users (name, email, password_hash, discord, applied_department, dates_available, hotel_needed, wed_loadout, sun_loadout, role, status, rank, department, blacklisted, clocked_in) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'volunteer', 'pending', 'Volunteer', '', 0, 0)
            ");
            $stmt->execute([$name, $email, $hashed, $discord, $appliedDept, $dates, $hotel, $wed, $sun]);

            echo json_encode(['success' => true]);
            break;

        case 'update_user': // <--- NEW ROUTE FOR APPROVE/DENY/RANK CHANGES
            requireRole($pdo, ['admin', 'coordinator'], ['Admin', 'Volunteer Coordinator']);
            $targetId = $input['id'] ?? '';
            if (!$targetId) throw new Exception("Missing user ID.");
            
            $updates = [];
            $params = [];
            foreach (['status', 'rank', 'department', 'blacklisted'] as $field) {
                if (isset($input[$field])) {
                    $updates[] = "`$field` = ?";
                    $params[] = $input[$field];
                }
            }
            if (empty($updates)) throw new Exception("No updates provided.");
            
            $params[] = $targetId;
            $pdo->prepare("UPDATE users SET " . implode(", ", $updates) . " WHERE id = ?")->execute($params);
            
            if (($input['status'] ?? '') === 'denied' || ($input['blacklisted'] ?? 0) == 1) {
                $pdo->prepare("UPDATE users SET clocked_in = 0 WHERE id = ?")->execute([$targetId]);
                $pdo->prepare("DELETE FROM user_shifts WHERE user_id = ?")->execute([$targetId]);
            }
            
            echo json_encode(getAppState($pdo, $_SESSION['user_id'] ?? null));
            break;

        case 'update_shifts': // <--- NEW ROUTE TO SAVE SCHEDULES
            $userId = requireUser();
            
            $shiftIds = $input['shiftIds'] ?? [];
            $pdo->prepare("DELETE FROM user_shifts WHERE user_id = ?")->execute([$userId]);
            
            if (!empty($shiftIds)) {
                $stmt = $pdo->prepare("INSERT INTO user_shifts (user_id, shift_id) VALUES (?, ?)");
                foreach ($shiftIds as $sId) { $stmt->execute([$userId, $sId]); }
            }
            echo json_encode(getAppState($pdo, $userId));
            break;

        case 'admin_assign_shift': // <--- NEW ROUTE FOR ADMIN DESK SHIFT ASSIGNMENT
            requireRole($pdo, ['admin', 'coordinator'], ['Admin', 'Volunteer Coordinator']);
            $targetUserId = $input['userId'] ?? '';
            $shiftId = $input['shiftId'] ?? '';
            $assignAction = $input['assignAction'] ?? ''; 
            
            if ($assignAction === 'assign') {
                $pdo->prepare("INSERT IGNORE INTO user_shifts (user_id, shift_id) VALUES (?, ?)")->execute([$targetUserId, $shiftId]);
            } else {
                $pdo->prepare("DELETE FROM user_shifts WHERE user_id = ? AND shift_id = ?")->execute([$targetUserId, $shiftId]);
            }
            echo json_encode(getAppState($pdo, $_SESSION['user_id'] ?? null));
            break;

        case 'create_shift':
            requireRole($pdo, ['admin'], ['Admin']);
            $department = trim($input['department'] ?? '');
            $title = trim($input['title'] ?? '');
            $day = trim($input['day'] ?? '');
            $time = trim($input['time'] ?? '');
            $hours = (float)($input['hours'] ?? 0);
            $capacity = (int)($input['capacity'] ?? 0);
            $note = trim($input['note'] ?? '');

            if (!$department || !$title || !$day || !$time || $hours < 1 || $capacity < 1) {
                throw new Exception("Department, title, day, time, hours, and capacity are required.");
            }

            $id = 'shift-' . bin2hex(random_bytes(4));
            $stmt = $pdo->prepare("
                INSERT INTO shifts (id, department, title, day, time, hours, capacity, note)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([$id, $department, $title, $day, $time, $hours, $capacity, $note]);

            echo json_encode(getAppState($pdo, $_SESSION['user_id'] ?? null));
            break;

        case 'clock':
            requireRole($pdo, ['admin'], ['Admin']);
            $lookup = trim(strtolower($input['lookup'] ?? ''));
            $clockedIn = (int)($input['clockedIn'] ?? 0);
            $time = $clockedIn ? date('Y-m-d H:i:s') : null;

            $stmt = $pdo->prepare("UPDATE users SET clocked_in = ?, clocked_at = ? WHERE LOWER(email) = ? OR LOWER(name) = ?");
            $stmt->execute([$clockedIn, $time, $lookup, $lookup]);

            if ($stmt->rowCount() === 0) throw new Exception("Could not find an approved user by that name or email.");

            echo json_encode(getAppState($pdo, $_SESSION['user_id'] ?? null));
            break;

        default:
            throw new Exception("Invalid API action.");
    }
} catch (Throwable $e) {
    error_log($e);
    jsonResponse(['error' => $e->getMessage()], 400);
}
