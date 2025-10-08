// server/src/routes/users.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse, User } from '../types';

const router = express.Router();

// Get all users
router.get('/', async (req, res: express.Response<ApiResponse<User[]>>) => {
  try {
    const result = await pool.query(
      'SELECT * FROM users ORDER BY created_at DESC'
    );
    
    res.json(successResponse(result.rows));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch users'));
  }
});

// Get user by ID
router.get('/:id', async (req, res: express.Response<ApiResponse<User>>) => {
  try {
    const { id } = req.params;
    
    const result = await pool.query(
      'SELECT * FROM users WHERE id = $1',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('User not found'));
    }
    
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch user'));
  }
});

// Create new user
router.post('/', async (req, res: express.Response<ApiResponse<User>>) => {
  try {
    const { phone_number, email } = req.body;
    
    if (!phone_number) {
      return res.status(400).json(errorResponse('Phone number is required'));
    }
    
    const result = await pool.query(
      `INSERT INTO users (phone_number, email) 
       VALUES ($1, $2) 
       RETURNING *`,
      [phone_number, email]
    );
    
    res.status(201).json(successResponse(result.rows[0], 'User created successfully'));
  } catch (error: any) {
    if (error.code === '23505') { // Unique violation
      res.status(400).json(errorResponse('Phone number already exists'));
    } else {
      res.status(500).json(handleApiError(error, 'Failed to create user'));
    }
  }
});

// Update user
router.put('/:id', async (req, res: express.Response<ApiResponse<User>>) => {
  try {
    const { id } = req.params;
    const { phone_number, email } = req.body;
    
    const result = await pool.query(
      `UPDATE users 
       SET phone_number = $1, email = $2, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $3 
       RETURNING *`,
      [phone_number, email, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('User not found'));
    }
    
    res.json(successResponse(result.rows[0], 'User updated successfully'));
  } catch (error: any) {
    if (error.code === '23505') {
      res.status(400).json(errorResponse('Phone number already exists'));
    } else {
      res.status(500).json(handleApiError(error, 'Failed to update user'));
    }
  }
});

export default router;