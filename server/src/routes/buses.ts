// server/src/routes/buses.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse, Bus } from '../types';

const router = express.Router();

// Get all buses
router.get('/', async (req, res: express.Response<ApiResponse<Bus[]>>) => {
  try {
    const result = await pool.query(
      `SELECT b.*, u.phone_number as driver_phone
       FROM buses b
       LEFT JOIN users u ON b.current_driver_id = u.id
       ORDER BY b.created_at DESC`
    );
    
    res.json(successResponse(result.rows));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch buses'));
  }
});

// Get bus by ID
router.get('/:id', async (req, res: express.Response<ApiResponse<Bus>>) => {
  try {
    const { id } = req.params;
    
    const result = await pool.query(
      `SELECT b.*, u.phone_number as driver_phone
       FROM buses b
       LEFT JOIN users u ON b.current_driver_id = u.id
       WHERE b.id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('Bus not found'));
    }
    
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch bus'));
  }
});

// Create new bus
router.post('/', async (req, res: express.Response<ApiResponse<Bus>>) => {
  try {
    const { license_plate, capacity, current_driver_id } = req.body;
    
    if (!license_plate || !capacity) {
      return res.status(400).json(errorResponse('License plate and capacity are required'));
    }
    
    const result = await pool.query(
      `INSERT INTO buses (license_plate, capacity, current_driver_id) 
       VALUES ($1, $2, $3) 
       RETURNING *`,
      [license_plate, capacity, current_driver_id]
    );
    
    res.status(201).json(successResponse(result.rows[0], 'Bus created successfully'));
  } catch (error: any) {
    if (error.code === '23505') {
      res.status(400).json(errorResponse('License plate already exists'));
    } else {
      res.status(500).json(handleApiError(error, 'Failed to create bus'));
    }
  }
});

export default router;