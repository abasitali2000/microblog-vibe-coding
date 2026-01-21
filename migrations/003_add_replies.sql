-- Add parent_id column to posts for replies (one-level deep replies)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM information_schema.columns
    WHERE table_name = 'posts' AND column_name = 'parent_id'
  ) THEN
    ALTER TABLE posts
      ADD COLUMN parent_id uuid REFERENCES posts(id) ON DELETE SET NULL;
  END IF;
END
$$;