# Delta H Scheduling System

Volunteer scheduling and admin management app for Delta H. It uses a plain HTML/CSS/JavaScript frontend with a PHP/MySQL backend.

## Features

- Volunteer applications with approval workflow
- Department and rank management
- Shift pickup and admin shift assignment
- Admin clock-in and clock-out station
- Hotel, loadout, schedule, and coverage tracking

## Requirements

- PHP 8.0 or newer with PDO MySQL enabled
- MySQL or MariaDB
- A web server that can run PHP, such as Apache, Nginx, or shared hosting with PHP support

## Setup

1. Create a MySQL database.
2. Import `database.sql`.
3. Copy `api/config.example.php` to `api/config.php`.
4. Edit `api/config.php` with your database host, name, username, and password.
5. Upload the project files to your PHP web host.
6. Visit `/api/setup_admin.php` once to create the first admin account.
7. Delete `api/setup_admin.php` from the live server after the admin account is created.

## Security Notes

- Do not commit or upload a real `api/config.php` to GitHub. It contains database credentials and is ignored by `.gitignore`.
- If the old database password was ever used on a real server, rotate it before publishing this repository.
- Management API actions require an approved admin or coordinator account.
- Admin-only actions require an approved admin account.

## Project Structure

```text
.
├── api/
│   ├── config.example.php
│   ├── db.php
│   ├── index.php
│   └── setup_admin.php
├── app.js
├── database.sql
├── index.html
├── styles.css
└── README.md
```

## Local Development

From the project folder, run:

```bash
php -S localhost:8000
```

Then open `http://localhost:8000` in a browser. The backend still needs a valid MySQL database and `api/config.php`.
