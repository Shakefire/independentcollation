DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = 'puo.local@example.com');
DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email = 'puo.local@example.com');
DELETE FROM users WHERE email = 'puo.local@example.com';
INSERT INTO users (id, full_name, email, password_hash, account_status, created_at, updated_at)
VALUES (
  '81f33e4c-30b4-4ad5-b168-a42d3b06ba72',
  'Local Migrated PUO',
  'puo.local@example.com',
  'pbkdf2-sha256$100000$DHJlbWBHBoL3WF1kxGHlIg==$TAUHjOFuyBXRxsielLnGsMs9qWvyM4pZ62CSvKS72oo=',
  'active',
  '2026-12-06T01:34:23.396Z',
  '2026-12-06T01:34:23.396Z'
);
INSERT INTO user_roles (id, user_id, role, created_at)
VALUES (
  'd06e2b73-26d4-4a39-aa2a-bbbad218a45f',
  '81f33e4c-30b4-4ad5-b168-a42d3b06ba72',
  'POLLING_UNIT_OFFICER',
  '2026-12-06T01:34:23.396Z'
);
