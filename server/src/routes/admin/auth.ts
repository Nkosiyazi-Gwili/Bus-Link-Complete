// server/src/routes/admin/auth.ts
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../../config/database';

const router = express.Router();

// Helper functions
const successResponse = (data: any, message: string = 'Success') => ({
  success: true,
  message,
  data
});

const errorResponse = (message: string) => ({
  success: false,
  error: message
});

// In your server/src/routes/admin/auth.ts login endpoint
router.post('/login', async (req, res) => {
  console.log('🔐 === ADMIN LOGIN ATTEMPT ===');
  console.log('📧 Request body:', req.body);

  const { username, email, password } = req.body;

  try {
    const identifier = username || email;
    console.log('🔍 Searching for user with identifier:', identifier);

    const result = await pool.query(
      `SELECT id, username, email, password_hash, role, is_active, permissions
       FROM admin_users 
       WHERE username = $1 OR email = $1`,
      [identifier]
    );

    console.log('📊 Database results:', result.rows.length);
    
    if (result.rows.length === 0) {
      console.log('❌ No user found with identifier:', identifier);
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const admin = result.rows[0];
    console.log('✅ User found:', admin.username);
    console.log('🔑 Stored hash:', admin.password_hash);
    console.log('👤 User active:', admin.is_active);

    // DEBUG: Hash the entered password to see what we get
    console.log('🔑 Entered password:', password);
    const enteredPasswordHash = await bcrypt.hash(password, 10);
    console.log('🔑 Hash of entered password:', enteredPasswordHash);
    
    // DEBUG: Compare the hashes directly
    console.log('🔑 Hashes match?', enteredPasswordHash === admin.password_hash);
    
    // Compare using bcrypt
    const isValidPassword = await bcrypt.compare(password, admin.password_hash);
    console.log('🔑 Bcrypt comparison result:', isValidPassword);

    if (!isValidPassword) {
      console.log('❌ Password mismatch');
      console.log('💡 The stored hash does not match the password "admin123"');
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    console.log('🎉 Login successful!');
    
    // Generate token
    const token = jwt.sign(
      { 
        adminId: admin.id, 
        username: admin.username,
        role: admin.role 
      },
      process.env.JWT_SECRET || 'buslink-secret-key-2024',
      { expiresIn: '24h' }
    );

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        admin: {
          id: admin.id,
          username: admin.username,
          email: admin.email,
          role: admin.role,
          permissions: admin.permissions
        }
      }
    });

  } catch (error) {
    console.error('💥 Login error:', error);
    res.status(500).json({ success: false, error: 'Login failed' });
  }
});
export default router;