<?php

declare(strict_types=1);

require __DIR__ . '/db.php';

$message = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $name = trim((string)($_POST['name'] ?? ''));
    $email = strtolower(trim((string)($_POST['email'] ?? '')));
    $password = (string)($_POST['password'] ?? '');

    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
        $message = 'Use a name, valid email, and password with at least 8 characters.';
    } else {
        $stmt = db()->prepare('SELECT COUNT(*) FROM users WHERE role = "admin"');
        $stmt->execute();
        if ((int)$stmt->fetchColumn() > 0) {
            $message = 'An admin already exists. Delete this file from your server.';
        } else {
            $stmt = db()->prepare('INSERT INTO users (name, email, password_hash, role, status, rank, department) VALUES (?, ?, ?, "admin", "approved", "Admin", "All")');
            $stmt->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT)]);
            $message = 'Admin created. Delete api/setup_admin.php from your server now.';
        }
    }
}
?>
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Create Admin</title>
    <style>
      body { font-family: system-ui, sans-serif; margin: 0; padding: 32px; background: #f4f6f8; color: #202124; }
      form { display: grid; gap: 14px; max-width: 420px; padding: 22px; background: white; border: 1px solid #d8dee8; border-radius: 8px; }
      label { display: grid; gap: 6px; font-weight: 700; }
      input, button { min-height: 42px; font: inherit; }
      input { padding: 8px 10px; }
      button { background: #0f766e; color: white; border: 0; border-radius: 7px; font-weight: 800; }
    </style>
  </head>
  <body>
    <form method="post">
      <h1>Create first admin</h1>
      <?php if ($message): ?><p><?= htmlspecialchars($message, ENT_QUOTES, 'UTF-8') ?></p><?php endif; ?>
      <label>Name <input name="name" required></label>
      <label>Email <input name="email" type="email" required></label>
      <label>Password <input name="password" type="password" minlength="8" required></label>
      <button>Create admin</button>
    </form>
  </body>
</html>
