// server/src/routes/tracking.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse, BusLocation } from '../types';

const router = express.Router();

// Update bus location
router.post('/location', async (req, res: express.Response<ApiResponse<BusLocation>>) => {
  try {
    const { bus_id, latitude, longitude } = req.body;
    
    if (!bus_id || latitude === undefined || longitude === undefined) {
      return res.status(400).json(errorResponse('Bus ID, latitude, and longitude are required'));
    }
    
    // Validate coordinates
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json(errorResponse('Invalid coordinates'));
    }
    
    const result = await pool.query(
      `INSERT INTO bus_locations (bus_id, latitude, longitude) 
       VALUES ($1, $2, $3) 
       RETURNING *`,
      [bus_id, latitude, longitude]
    );
    
    res.json(successResponse(result.rows[0], 'Location updated successfully'));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to update location'));
  }
});

// Get current bus location
router.get('/bus/:busId/current', async (req, res: express.Response<ApiResponse<BusLocation>>) => {
  try {
    const { busId } = req.params;
    
    const result = await pool.query(
      `SELECT * FROM bus_locations 
       WHERE bus_id = $1 
       ORDER BY timestamp DESC 
       LIMIT 1`,
      [busId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('No location data found for this bus'));
    }
    
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch bus location'));
  }
});

// Get bus location history
router.get('/bus/:busId/history', async (req, res: express.Response<ApiResponse<BusLocation[]>>) => {
  try {
    const { busId } = req.params;
    const { hours = 24, limit = 100 } = req.query;
    
    const result = await pool.query(
      `SELECT * FROM bus_locations 
       WHERE bus_id = $1 AND timestamp >= NOW() - INTERVAL '${hours} hours'
       ORDER BY timestamp DESC
       LIMIT $2`,
      [busId, limit]
    );
    
    res.json(successResponse(result.rows));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch location history'));
  }
});

// Get all active buses with their latest locations
router.get('/active-buses', async (req, res: express.Response<ApiResponse<any[]>>) => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT ON (b.id)
         b.id as bus_id,
         b.license_plate,
         b.capacity,
         bl.latitude,
         bl.longitude,
         bl.timestamp,
         u.phone_number as driver_phone
       FROM buses b
       LEFT JOIN bus_locations bl ON b.id = bl.bus_id
       LEFT JOIN users u ON b.current_driver_id = u.id
       WHERE b.is_active = true
         AND bl.timestamp >= NOW() - INTERVAL '1 hour'
       ORDER BY b.id, bl.timestamp DESC`
    );
    
    res.json(successResponse(result.rows));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch active buses'));
  }
});

// Get ETA for booking
router.get('/eta/:bookingId', async (req, res: express.Response<ApiResponse>) => {
  try {
    const { bookingId } = req.params;
    
    // Get booking details
    const bookingResult = await pool.query(
      `SELECT b.*, bus.id as bus_id, r.start_point, r.end_point
       FROM bookings b
       JOIN buses bus ON b.bus_id = bus.id
       JOIN routes r ON b.route_id = r.id
       WHERE b.id = $1`,
      [bookingId]
    );
    
    if (bookingResult.rows.length === 0) {
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    const booking = bookingResult.rows[0];
    
    // Get latest bus location
    const locationResult = await pool.query(
      `SELECT * FROM bus_locations 
       WHERE bus_id = $1 
       ORDER BY timestamp DESC 
       LIMIT 1`,
      [booking.bus_id]
    );
    
    if (locationResult.rows.length === 0) {
      return res.status(404).json(errorResponse('No location data available for this bus'));
    }
    
    const currentLocation = locationResult.rows[0];
    
    // Calculate ETA (simplified - in real app, use Google Maps API)
    const travelTime = new Date(booking.travel_time).getTime();
    const now = new Date().getTime();
    const timeDiff = travelTime - now;
    
    const etaMinutes = Math.max(0, Math.floor(timeDiff / (1000 * 60)));
    
    // Mock distance calculation (in real app, use actual route calculation)
    const distanceKm = Math.random() * 10 + 2; // 2-12 km
    
    res.json(successResponse({
      eta_minutes: etaMinutes,
      distance_km: distanceKm.toFixed(1),
      current_location: {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude
      },
      bus_status: etaMinutes <= 5 ? 'arriving_soon' : 'on_way',
      next_stop: booking.start_point
    }));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to calculate ETA'));
  }
});

export default router;