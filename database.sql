CREATE TABLE users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    discord VARCHAR(120) DEFAULT '',
    applied_department VARCHAR(120) DEFAULT '',
    dates_available VARCHAR(255) DEFAULT '',
    hotel_needed ENUM('No', 'Yes') NOT NULL DEFAULT 'No',
    wed_loadout TINYINT(1) NOT NULL DEFAULT 0,
    sun_loadout TINYINT(1) NOT NULL DEFAULT 0,
    role VARCHAR(40) NOT NULL DEFAULT 'volunteer',
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    rank VARCHAR(80) NOT NULL DEFAULT 'Volunteer',
    department VARCHAR(120) DEFAULT '',
    blacklisted TINYINT(1) NOT NULL DEFAULT 0,
    clocked_in TINYINT(1) NOT NULL DEFAULT 0,
    clocked_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE shifts (
    id VARCHAR(80) PRIMARY KEY,
    department VARCHAR(120) NOT NULL,
    title VARCHAR(160) NOT NULL,
    day VARCHAR(40) NOT NULL,
    time VARCHAR(80) NOT NULL,
    hours DECIMAL(5,2) NOT NULL DEFAULT 0,
    capacity INT UNSIGNED NOT NULL DEFAULT 1,
    note VARCHAR(255) DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_shifts (
    user_id INT UNSIGNED NOT NULL,
    shift_id VARCHAR(80) NOT NULL,
    PRIMARY KEY (user_id, shift_id),
    CONSTRAINT fk_user_shifts_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_user_shifts_shift
        FOREIGN KEY (shift_id) REFERENCES shifts(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO shifts (id, department, title, day, time, hours, capacity, note) VALUES
('reg-fri-am', 'Registration/InfoDesk', 'Badge pickup desk', 'Friday', '9:00 AM - 1:00 PM', 4, 4, 'Fast check-in line'),
('events-maid', 'Tech Maids', 'Maid cafe seating', 'Saturday', '11:00 AM - 3:00 PM', 4, 4, 'Hospitality'),
('load-out', 'Load Out Crew', 'Vendor hall load-out', 'Sunday', '3:00 PM - 7:00 PM', 4, 8, 'Closeout crew');
