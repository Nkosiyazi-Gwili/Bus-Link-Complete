// server/src/routes/admin/analytics.ts
import express from 'express';
import { pool } from '../../config/database';
import { successResponse, errorResponse } from '../../utils/apiHelpers';
import { authMiddleware } from '../../middleware/auth';
import { Parser } from 'json2csv';

const router = express.Router();

// Get analytics overview
router.get('/overview', authMiddleware, async (req, res) => {
  try {
    const { period = '7d' } = req.query;
    
    // Calculate date range based on period
    let dateRange = '7 DAY';
    if (period === '30d') dateRange = '30 DAY';
    else if (period === '90d') dateRange = '90 DAY';
    else if (period === '1y') dateRange = '1 YEAR';

    // Get main analytics overview
    const overviewResult = await pool.query(`
      SELECT 
        -- Total metrics
        COUNT(*) as total_bookings,
        COUNT(*) FILTER (WHERE status = 'completed') as completed_rides,
        COUNT(*) FILTER (WHERE status = 'completed' AND sensor_passenger_count != expected_passenger_count) as flagged_rides,
        
        -- Revenue metrics
        COALESCE(SUM(fare_amount FILTER (WHERE payment_status = 'paid')), 0) as total_revenue,
        COALESCE(SUM(donation_amount FILTER (WHERE payment_status = 'paid')), 0) as total_donations,
        
        -- Occupancy metrics
        ROUND(AVG(
          CASE 
            WHEN sensor_passenger_count IS NOT NULL AND capacity > 0 
            THEN (sensor_passenger_count::DECIMAL / capacity) * 100 
            ELSE NULL 
          END
        ), 2) as average_occupancy,
        
        -- Today's metrics
        COUNT(*) FILTER (WHERE DATE(created_at) = CURRENT_DATE) as today_bookings,
        COUNT(*) FILTER (WHERE status = 'completed' AND DATE(created_at) = CURRENT_DATE) as today_completed,
        COALESCE(SUM(fare_amount FILTER (WHERE payment_status = 'paid' AND DATE(created_at) = CURRENT_DATE)), 0) as today_revenue
        
      FROM bookings b
      LEFT JOIN buses bus ON b.bus_id = bus.id
      LEFT JOIN ride_completions rc ON b.id = rc.booking_id
      WHERE b.created_at >= CURRENT_DATE - INTERVAL '${dateRange}'
    `);

    // Get revenue trend (last 7 days)
    const revenueTrendResult = await pool.query(`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as bookings,
        COUNT(*) FILTER (WHERE status = 'completed') as completed_rides,
        COALESCE(SUM(fare_amount FILTER (WHERE payment_status = 'paid')), 0) as revenue,
        COALESCE(SUM(donation_amount FILTER (WHERE payment_status = 'paid')), 0) as donations
      FROM bookings 
      WHERE created_at >= CURRENT_DATE - INTERVAL '7 DAYS'
      GROUP BY DATE(created_at)
      ORDER BY date
    `);

    // Get route performance
    const routePerformanceResult = await pool.query(`
      SELECT 
        r.name as route_name,
        COUNT(*) as total_bookings,
        COUNT(*) FILTER (WHERE b.status = 'completed') as completed_rides,
        COALESCE(SUM(b.fare_amount FILTER (WHERE b.payment_status = 'paid')), 0) as revenue,
        ROUND(AVG(
          CASE 
            WHEN rc.sensor_passenger_count IS NOT NULL AND bus.capacity > 0 
            THEN (rc.sensor_passenger_count::DECIMAL / bus.capacity) * 100 
            ELSE NULL 
          END
        ), 2) as occupancy_rate
      FROM bookings b
      LEFT JOIN routes r ON b.route_id = r.id
      LEFT JOIN buses bus ON b.bus_id = bus.id
      LEFT JOIN ride_completions rc ON b.id = rc.booking_id
      WHERE b.created_at >= CURRENT_DATE - INTERVAL '${dateRange}'
      GROUP BY r.id, r.name
      ORDER BY revenue DESC
      LIMIT 10
    `);

    // Get recent flagged rides
    const flaggedRidesResult = await pool.query(`
      SELECT 
        b.booking_code,
        r.name as route_name,
        u.first_name,
        u.last_name,
        rc.sensor_passenger_count,
        rc.expected_passenger_count,
        ABS(rc.sensor_passenger_count - rc.expected_passenger_count) as discrepancy,
        rc.completion_time
      FROM ride_completions rc
      JOIN bookings b ON rc.booking_id = b.id
      JOIN routes r ON b.route_id = r.id
      JOIN users u ON b.user_id = u.id
      WHERE rc.sensor_passenger_count != rc.expected_passenger_count
      ORDER BY rc.completion_time DESC
      LIMIT 10
    `);

    const overview = overviewResult.rows[0];
    
    res.json(successResponse({
      overview: {
        completedRides: parseInt(overview.completed_rides) || 0,
        totalRevenue: parseFloat(overview.total_revenue) || 0,
        totalDonations: parseFloat(overview.total_donations) || 0,
        averageOccupancy: parseFloat(overview.average_occupancy) || 0,
        flaggedRides: parseInt(overview.flagged_rides) || 0,
        totalBookings: parseInt(overview.total_bookings) || 0,
        todayBookings: parseInt(overview.today_bookings) || 0,
        todayCompleted: parseInt(overview.today_completed) || 0,
        todayRevenue: parseFloat(overview.today_revenue) || 0,
        netRevenue: (parseFloat(overview.total_revenue) || 0) + (parseFloat(overview.total_donations) || 0)
      },
      revenueTrend: revenueTrendResult.rows,
      routePerformance: routePerformanceResult.rows,
      flaggedRides: flaggedRidesResult.rows
    }));

  } catch (error) {
    console.error('Analytics overview error:', error);
    res.status(500).json(errorResponse('Failed to load analytics data'));
  }
});

// Export analytics data to CSV
router.get('/export', authMiddleware, async (req, res) => {
  try {
    const { type = 'bookings', startDate, endDate } = req.query;

    let query = '';
    let filename = '';

    switch (type) {
      case 'bookings':
        query = `
          SELECT 
            b.booking_code,
            r.name as route_name,
            r.start_point,
            r.end_point,
            u.first_name,
            u.last_name,
            u.phone_number,
            b.travel_time,
            b.fare_amount,
            b.status,
            b.payment_status,
            COALESCE(rc.donation_amount, 0) as donation_amount,
            b.created_at
          FROM bookings b
          LEFT JOIN routes r ON b.route_id = r.id
          LEFT JOIN users u ON b.user_id = u.id
          LEFT JOIN ride_completions rc ON b.id = rc.booking_id
          WHERE b.created_at BETWEEN $1 AND $2
          ORDER BY b.created_at DESC
        `;
        filename = 'bookings_export.csv';
        break;

      case 'revenue':
        query = `
          SELECT 
            DATE(b.created_at) as date,
            COUNT(*) as total_bookings,
            COUNT(*) FILTER (WHERE b.status = 'completed') as completed_rides,
            SUM(b.fare_amount) as total_fare_revenue,
            COALESCE(SUM(rc.donation_amount), 0) as total_donations,
            (SUM(b.fare_amount) + COALESCE(SUM(rc.donation_amount), 0)) as total_revenue
          FROM bookings b
          LEFT JOIN ride_completions rc ON b.id = rc.booking_id
          WHERE b.payment_status = 'paid' 
            AND b.created_at BETWEEN $1 AND $2
          GROUP BY DATE(b.created_at)
          ORDER BY date
        `;
        filename = 'revenue_export.csv';
        break;

      case 'occupancy':
        query = `
          SELECT 
            r.name as route_name,
            bus.license_plate,
            DATE(b.travel_time) as travel_date,
            rc.sensor_passenger_count,
            bus.capacity,
            ROUND((rc.sensor_passenger_count::DECIMAL / bus.capacity) * 100, 2) as occupancy_rate,
            rc.completion_time
          FROM ride_completions rc
          JOIN bookings b ON rc.booking_id = b.id
          JOIN routes r ON b.route_id = r.id
          JOIN buses bus ON b.bus_id = bus.id
          WHERE rc.completion_time BETWEEN $1 AND $2
            AND rc.sensor_passenger_count IS NOT NULL
          ORDER BY rc.completion_time DESC
        `;
        filename = 'occupancy_export.csv';
        break;

      default:
        return res.status(400).json(errorResponse('Invalid export type'));
    }

    // Set date range (default to last 30 days)
    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const result = await pool.query(query, [start, end]);

    // Convert to CSV
    const json2csv = new Parser();
    const csv = json2csv.parse(result.rows);

    // Set headers for file download
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);

  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json(errorResponse('Failed to export data'));
  }
});

// Get detailed analytics with filters
router.get('/detailed', authMiddleware, async (req, res) => {
  try {
    const { startDate, endDate, routeId } = req.query;
    
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];

    if (startDate) {
      params.push(startDate);
      whereClause += ` AND b.created_at >= $${params.length}`;
    }

    if (endDate) {
      params.push(endDate);
      whereClause += ` AND b.created_at <= $${params.length}`;
    }

    if (routeId) {
      params.push(routeId);
      whereClause += ` AND b.route_id = $${params.length}`;
    }

    const detailedResult = await pool.query(`
      SELECT 
        -- Date metrics
        DATE(b.created_at) as date,
        
        -- Booking metrics
        COUNT(*) as total_bookings,
        COUNT(*) FILTER (WHERE b.status = 'completed') as completed_bookings,
        COUNT(*) FILTER (WHERE b.status = 'pending') as pending_bookings,
        COUNT(*) FILTER (WHERE b.status = 'cancelled') as cancelled_bookings,
        
        -- Revenue metrics
        COALESCE(SUM(b.fare_amount FILTER (WHERE b.payment_status = 'paid')), 0) as fare_revenue,
        COALESCE(SUM(rc.donation_amount FILTER (WHERE b.payment_status = 'paid')), 0) as donation_revenue,
        COALESCE(SUM(b.fare_amount FILTER (WHERE b.payment_status = 'paid')) + 
                SUM(rc.donation_amount FILTER (WHERE b.payment_status = 'paid')), 0) as total_revenue,
        
        -- Occupancy metrics
        ROUND(AVG(
          CASE 
            WHEN rc.sensor_passenger_count IS NOT NULL AND bus.capacity > 0 
            THEN (rc.sensor_passenger_count::DECIMAL / bus.capacity) * 100 
            ELSE NULL 
          END
        ), 2) as avg_occupancy,
        
        -- Flagged rides
        COUNT(*) FILTER (WHERE rc.sensor_passenger_count != rc.expected_passenger_count) as flagged_rides
        
      FROM bookings b
      LEFT JOIN ride_completions rc ON b.id = rc.booking_id
      LEFT JOIN buses bus ON b.bus_id = bus.id
      ${whereClause}
      GROUP BY DATE(b.created_at)
      ORDER BY date DESC
      LIMIT 30
    `, params);

    res.json(successResponse(detailedResult.rows));

  } catch (error) {
    console.error('Detailed analytics error:', error);
    res.status(500).json(errorResponse('Failed to load detailed analytics'));
  }
});

export default router;