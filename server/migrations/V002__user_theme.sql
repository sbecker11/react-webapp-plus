-- The colour theme each user last chose. It follows the account to every browser.
ALTER TABLE users
  ADD COLUMN theme text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light'));
