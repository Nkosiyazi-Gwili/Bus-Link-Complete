// server/src/routes/routes.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse, Route } from '../types';

const router = express.Router();

// Get all routes
router.get('/', async (req, res: express.Response<ApiResponse<Route[]>>) => {
  try {
    const result = await pool.query(
      'SELECT * FROM routes ORDER BY name'
    );
    
    res.json(successResponse(result.rows));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch routes'));
  }
});

// Get route by ID
router.get('/:id', async (req, res: express.Response<ApiResponse<Route>>) => {
  try {
    const { id } = req.params;
    
    const result = await pool.query(
      'SELECT * FROM routes WHERE id = $1',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('Route not found'));
    }
    
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch route'));
  }
});

// Create new route
router.post('/', async (req, res: express.Response<ApiResponse<Route>>) => {
  try {
    const { name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare } = req.body;
    
    if (!name || !start_point || !end_point) {
      return res.status(400).json(errorResponse('Name, start point, and end point are required'));
    }
    
    const result = await pool.query(
      `INSERT INTO routes (name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare) 
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING *`,
      [name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare]
    );
    
    res.status(201).json(successResponse(result.rows[0], 'Route created successfully'));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to create route'));
  }
});

// Update route
router.put('/:id', async (req, res: express.Response<ApiResponse<Route>>) => {
  try {
    const { id } = req.params;
    const { name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare } = req.body;
    
    const result = await pool.query(
      `UPDATE routes 
       SET name = $1, start_point = $2, end_point = $3, distance_km = $4, 
           estimated_duration_minutes = $5, base_fare = $6 
       WHERE id = $7 
       RETURNING *`,
      [name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('Route not found'));
    }
    
    res.json(successResponse(result.rows[0], 'Route updated successfully'));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to update route'));
  }
});

export default router;