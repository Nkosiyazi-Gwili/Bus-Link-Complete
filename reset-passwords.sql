-- Use this verified bcrypt hash for "admin123"
UPDATE admin_users SET password_hash = '$2a$10$3KTZsLdItOQFX1DTCUu4ROpoNMsL9NEzphHY2e149uwlOC8YcYrj6' 
WHERE username = 'admin';

UPDATE admin_users SET password_hash = '$2a$10$3KTZsLdItOQFX1DTCUu4ROpoNMsL9NEzphHY2e149uwlOC8YcYrj6' 
WHERE username IN ('operator1', 'operator2', 'testadmin');