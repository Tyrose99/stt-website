import { neon } from '@neondatabase/serverless';

let client = null;
export const sql = (...args) => {
  if (!client) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    client = neon(process.env.DATABASE_URL);
  }
  return client(...args);
};
