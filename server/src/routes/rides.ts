// server/src/routes/rides.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse, RideCompletion } from '../types';

const router = express.Router();

// Complete ride
router.post('/complete', async (req, res: express.Response<ApiResponse<RideCompletion>>) => {
  try {
    const { booking_id, sensor_count, expected_count, rider_feedback, donation_amount } = req.body;
    
    if (!booking_id || sensor_count === undefined || expected_count === undefined) {
      return res.status(400).json(errorResponse('Booking ID, sensor count, and expected count are required'));
    }
    
    // Check if booking exists and is not already completed
    const bookingCheck = await pool.query(
      'SELECT status FROM bookings WHERE id = $1',
      [booking_id]
    );
    
    if (bookingCheck.rows.length === 0) {
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    if (bookingCheck.rows[0].status === 'completed') {
      return res.status(400).json(errorResponse('Ride already completed'));
    }
    
    // Create ride completion record
    const result = await pool.query(
      `INSERT INTO ride_completions 
       (booking_id, sensor_passenger_count, expected_passenger_count, rider_feedback, donation_amount) 
       VALUES ($1, $2, $3, $4, $5) 
       RETURNING *`,
      [booking_id, sensor_count, expected_count, rider_feedback, donation_amount]
    );
    
    // Update booking status to completed
    await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2',
      ['completed', booking_id]
    );
    
    const rideCompletion = result.rows[0];
    
    // Check for passenger count mismatch (anti-corruption feature)
    const isMismatch = sensor_count !== expected_count;
    if (isMismatch) {
      console.log(`🚨 Passenger count mismatch detected for booking ${booking_id}`);
      // In a real system, you'd send an alert to admin here
    }
    
    res.json(successResponse(rideCompletion, 'Ride completed successfully'));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to complete ride'));
  }
});

// Get ride completion by booking ID
router.get('/completion/:bookingId', async (req, res: express.Response<ApiResponse<RideCompletion>>) => {
  try {
    const { bookingId } = req.params;
    
    const result = await pool.query(
      'SELECT * FROM ride_completions WHERE booking_id = $1',
      [bookingId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('Ride completion record not found'));
    }
    
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch ride completion'));
  }
});

export default router;