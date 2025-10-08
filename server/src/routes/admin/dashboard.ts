// server/src/routes/admin/dashboard.ts
import express from 'express';
import { pool } from '../../config/database';
import { successResponse, errorResponse } from '../../utils/apiHelpers';
import { authMiddleware } from '../../middleware/auth';

const router = express.Router();

// Get dashboard overview
router.get('/overview', authMiddleware, async (req, res) => {
  try {
    // Get total bookings count
    const bookingsResult = await pool.query(`
      SELECT 
        COUNT(*) as total_bookings,
        COUNT(*) FILTER (WHERE status = 'confirmed') as confirmed_bookings,
        COUNT(*) FILTER (WHERE status = 'completed') as completed_bookings,
        COUNT(*) FILTER (WHERE status = 'pending') as pending_bookings,
        SUM(fare_amount) FILTER (WHERE payment_status = 'paid') as total_revenue
      FROM bookings
      WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
    `);

    // Get active buses count
    const busesResult = await pool.query(`
      SELECT 
        COUNT(*) as total_buses,
        COUNT(*) FILTER (WHERE is_active = true) as active_buses,
        COUNT(*) FILTER (WHERE maintenance_status != 'ok') as maintenance_buses
      FROM buses
    `);

    // Get recent bookings
    const recentBookingsResult = await pool.query(`
      SELECT 
        b.*,
        r.name as route_name,
        r.start_point,
        r.end_point,
        bus.license_plate,
        u.first_name,
        u.last_name,
        u.phone_number
      FROM bookings b
      LEFT JOIN routes r ON b.route_id = r.id
      LEFT JOIN buses bus ON b.bus_id = bus.id
      LEFT JOIN users u ON b.user_id = u.id
      ORDER BY b.created_at DESC
      LIMIT 10
    `);

    // Get revenue chart data (last 7 days)
    const revenueResult = await pool.query(`
      SELECT 
        DATE(created_at) as date,
        SUM(fare_amount) as revenue,
        COUNT(*) as bookings
      FROM bookings 
      WHERE payment_status = 'paid' 
        AND created_at >= CURRENT_DATE - INTERVAL '7 days'
      GROUP BY DATE(created_at)
      ORDER BY date
    `);

    res.json(successResponse({
      overview: {
        ...bookingsResult.rows[0],
        ...busesResult.rows[0]
      },
      recentBookings: recentBookingsResult.rows,
      revenueData: revenueResult.rows
    }));

  } catch (error) {
    console.error('Dashboard overview error:', error);
    res.status(500).json(errorResponse('Failed to load dashboard data'));
  }
});

// Get buses management data
router.get('/buses', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        b.*,
        r.name as current_route_name,
        u.first_name as driver_first_name,
        u.last_name as driver_last_name,
        u.phone_number as driver_phone
      FROM buses b
      LEFT JOIN routes r ON b.current_route_id = r.id
      LEFT JOIN users u ON b.current_driver_id = u.id
      ORDER BY b.is_active DESC, b.license_plate
    `);

    res.json(successResponse(result.rows));
  } catch (error) {
    console.error('Buses fetch error:', error);
    res.status(500).json(errorResponse('Failed to load buses data'));
  }
});

// Update bus assignment
router.patch('/buses/:id/assign', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { route_id, driver_id } = req.body;

  try {
    const result = await pool.query(
      `UPDATE buses 
       SET current_route_id = $1, current_driver_id = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3 
       RETURNING *`,
      [route_id, driver_id, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('Bus not found'));
    }

    // Log the action
    await pool.query(
      `INSERT INTO operator_logs (admin_id, action, resource_type, resource_id, details)
       VALUES ($1, $2, $3, $4, $5)`,
      [(req as any).adminId, 'UPDATE', 'bus', id, { route_id, driver_id }]
    );

    res.json(successResponse(result.rows[0], 'Bus assignment updated'));

  } catch (error) {
    console.error('Bus assignment error:', error);
    res.status(500).json(errorResponse('Failed to update bus assignment'));
  }
});

// Get all bookings with filters
router.get('/bookings', authMiddleware, async (req, res) => {
  try {
    const { status, date, page = 1, limit = 20 } = req.query;
    
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];
    let paramCount = 0;

    if (status) {
      paramCount++;
      whereClause += ` AND b.status = $${paramCount}`;
      params.push(status);
    }

    if (date) {
      paramCount++;
      whereClause += ` AND DATE(b.travel_time) = $${paramCount}`;
      params.push(date);
    }

    const offset = (Number(page) - 1) * Number(limit);
    paramCount++;
    params.push(Number(limit));
    paramCount++;
    params.push(offset);

    const result = await pool.query(`
      SELECT 
        b.*,
        r.name as route_name,
        r.start_point,
        r.end_point,
        bus.license_plate,
        u.first_name,
        u.last_name,
        u.phone_number,
        u.email
      FROM bookings b
      LEFT JOIN routes r ON b.route_id = r.id
      LEFT JOIN buses bus ON b.bus_id = bus.id
      LEFT JOIN users u ON b.user_id = u.id
      ${whereClause}
      ORDER BY b.created_at DESC
      LIMIT $${paramCount - 1} OFFSET $${paramCount}
    `, params);

    // Get total count
    const countResult = await pool.query(`
      SELECT COUNT(*) 
      FROM bookings b
      ${whereClause}
    `, params.slice(0, -2));

    res.json(successResponse({
      bookings: result.rows,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total: parseInt(countResult.rows[0].count),
        pages: Math.ceil(parseInt(countResult.rows[0].count) / Number(limit))
      }
    }));

  } catch (error) {
    console.error('Bookings fetch error:', error);
    res.status(500).json(errorResponse('Failed to load bookings'));
  }
});

// Update booking status
router.patch('/bookings/:id/status', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  try {
    const result = await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json(errorResponse('Booking not found'));
    }

    // Log the action
    await pool.query(
      `INSERT INTO operator_logs (admin_id, action, resource_type, resource_id, details)
       VALUES ($1, $2, $3, $4, $5)`,
      [(req as any).adminId, 'UPDATE', 'booking', id, { status }]
    );

    res.json(successResponse(result.rows[0], 'Booking status updated'));

  } catch (error) {
    console.error('Booking status update error:', error);
    res.status(500).json(errorResponse('Failed to update booking status'));
  }
});

export default router;