-- Disable only the exact privileged identities and shared password hashes from
-- development seed 002. Preserve rotated/custom accounts and every booking row.
-- Review identity matches on a staging copy before applying to a live database.
BEGIN;
UPDATE public.admins AS account
SET status = 'inactive'
FROM (VALUES
    (1::bigint, 'admin', 'admin@yanghomestay.com', '$2y$10$QfOumZHM5rSTdRpaya1cgO4ikV4NICu9G/G5TcVSt62q81VLZ.TIG'),
    (2::bigint, 'manager', 'manager@yanghomestay.com', '$2y$10$cHUdmgUYh60J6bfj9NUMEeBdkvI.s4LJWHhRc09geZcYBL9Mibz9.'),
    (3::bigint, 'staff', 'staff@yanghomestay.com', '$2y$10$q6Fw8/ErZC16grgrrvI9au/mCQEb/Pksw8o.mqr6mfWqpZN9fbgme')
) AS seed(id, username, email, password_hash)
WHERE account.id = seed.id
  AND account.username = seed.username
  AND account.email = seed.email
  AND account.password_hash = seed.password_hash
  AND account.status <> 'inactive';
COMMIT;
