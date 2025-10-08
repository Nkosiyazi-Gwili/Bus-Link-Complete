// server/src/scripts/seed.ts
import { pool } from '../config/database.js';

async function seedDatabase() {
  try {
    console.log('🌱 Seeding database with sample data...');

    // Insert sample routes
    await pool.query(`
      INSERT INTO routes (id, name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare) 
      VALUES 
        (uuid_generate_v4(), 'Route 1', 'Pretoria Central', 'Johannesburg CBD', 55, 75, 25),
        (uuid_generate_v4(), 'Route 2', 'Soweto', 'Sandton', 30, 45, 15),
        (uuid_generate_v4(), 'Route 3', 'Alexandra', 'Midrand', 25, 35, 12),
        (uuid_generate_v4(), 'Route 4', 'Mabopane', 'Hatfield', 35, 50, 18)
      ON CONFLICT DO NOTHING
    `);

    // Insert sample buses
    await pool.query(`
      INSERT INTO buses (id, license_plate, capacity) 
      VALUES 
        (uuid_generate_v4(), 'ABC123EC', 45),
        (uuid_generate_v4(), 'DEF456GP', 35),
        (uuid_generate_v4(), 'GHI789MP', 40)
      ON CONFLICT DO NOTHING
    `);

    console.log('✅ Database seeded successfully!');
  } catch (error) {
    console.error('❌ Database seeding failed:', error);
  } finally {
    await pool.end();
  }
}

seedDatabase();