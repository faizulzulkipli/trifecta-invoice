// Optional: install the tables from the command line instead of using the setup page or Supabase's SQL Editor.
// Usage: npm run db:setup   (needs DATABASE_URL in .env)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../db');
(async () => {
  if (!db.isConfigured()) throw new Error('DATABASE_URL is not set. Put it in .env first.');
  await db.query(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8'));
  console.log('Schema and default data installed.');
  await db.pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
