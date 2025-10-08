// server/src/routes/analytics.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse } from '../types';

const router = express.Router();

// Get dashboard statistics
router.get('/dashboard', async (req, res: express.Response<ApiResponse>) => {
  try {
    const { start_date, end_date } = req.query;
    
    let dateFilter = '';
    let queryParams: any[] = [];
    
    if (start_date && end_date) {
      dateFilter = 'WHERE DATE(rc.created_at) BETWEEN $1 AND $2';
      queryParams = [start_date, end_date];
    }
    
    const [
      totalRides,
      totalRevenue,
      avgOccupancy,
      flaggedRides,
      totalDonations,
      activeBuses
    ] = await Promise.all([
      // Total rides
      pool.query(`SELECT COUNT(*) FROM ride_completions rc ${dateFilter}`, queryParams),
      
      // Total revenue
      pool.query(`SELECT SUM(b.fare_amount) FROM bookings b 
                 JOIN ride_completions rc ON b.id = rc.booking_id 
                 ${dateFilter}`, queryParams),
      
      // Average occupancy
      pool.query(`SELECT AVG(rc.sensor_passenger_count::decimal / b.fare_amount * 10) 
                 FROM ride_completions rc 
                 JOIN bookings b ON rc.booking_id = b.id 
                 ${dateFilter}`, queryParams),
      
      // Flagged rides (mismatch)
      pool.query(`SELECT COUNT(*) FROM ride_completions 
                 WHERE sensor_passenger_count != expected_passenger_count 
                 ${dateFilter.replace('WHERE', 'AND')}`, 
                 dateFilter ? queryParams : []),
      
      // Total donations
      pool.query(`SELECT SUM(donation_amount) FROM ride_completions ${dateFilter}`, queryParams),
      
      // Active buses
      pool.query('SELECT COUNT(*) FROM buses WHERE is_active = true')
    ]);

    const stats = {
      total_rides: parseInt(totalRides.rows[0].count) || 0,
      total_revenue: parseFloat(totalRevenue.rows[0].sum) || 0,
      average_occupancy: parseFloat(avgOccupancy.rows[0].avg) || 0,
      flagged_rides: parseInt(flaggedRides.rows[0].count) || 0,
      total_donations: parseFloat(totalDonations.rows[0].sum) || 0,
      active_buses: parseInt(activeBuses.rows[0].count) || 0
    };

    res.json(successResponse(stats));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch analytics'));
  }
});

// Get revenue trends
router.get('/revenue-trends', async (req, res: express.Response<ApiResponse>) => {
  try {
    const { days = 7 } = req.query;
    
    const result = await pool.query(
      `SELECT DATE(rc.created_at) as date, 
              SUM(b.fare_amount) as daily_revenue,
              COUNT(*) as ride_count
       FROM ride_completions rc
       JOIN bookings b ON rc.booking_id = b.id
       WHERE rc.created_at >= CURRENT_DATE - INTERVAL '${days} days'
       GROUP BY DATE(rc.created_at)
       ORDER BY date`
    );
    
    res.json(successResponse(result.rows));
  } catch (error) {
    res.status(500).json(handleApiError(error, 'Failed to fetch revenue trends'));
  }
});

export default router;