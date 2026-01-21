-- Add password hash column to users for authentication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM information_schema.columns 
    WHERE table_name = 'users' AND column_name = 'password_hash'
  ) THEN
    ALTER TABLE users
      ADD COLUMN password_hash TEXT;
  END IF;
END
$$;