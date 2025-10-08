// server/src/routes/bookings.ts
import express from 'express';
import { pool } from '../config/database';
import { generateBookingCode, generateQRCode } from '../utils/helpers';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { ApiResponse, Booking } from '../types';

const router = express.Router();

// Get all bookings
router.get('/', async (req, res: express.Response<ApiResponse<Booking[]>>) => {
  try {
    console.log('📖 Fetching all bookings...');
    
    const result = await pool.query(
      `SELECT b.*, r.name as route_name, r.start_point, r.end_point,
              bus.license_plate
       FROM bookings b
       LEFT JOIN routes r ON b.route_id = r.id
       LEFT JOIN buses bus ON b.bus_id = bus.id
       ORDER BY b.created_at DESC`
    );
    
    console.log(`✅ Found ${result.rows.length} bookings`);
    res.json(successResponse(result.rows));
  } catch (error) {
    console.error('❌ Failed to fetch bookings:', error);
    res.status(500).json(handleApiError(error, 'Failed to fetch bookings'));
  }
});

// Get booking by ID
router.get('/:id', async (req, res: express.Response<ApiResponse<Booking>>) => {
  try {
    const { id } = req.params;
    console.log(`🔍 Fetching booking by ID: ${id}`);
    
    const result = await pool.query(
      `SELECT b.*, r.name as route_name, r.start_point, r.end_point,
              bus.license_plate
       FROM bookings b
       LEFT JOIN routes r ON b.route_id = r.id
       LEFT JOIN buses bus ON b.bus_id = bus.id
       WHERE b.id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      console.log(`❌ Booking not found with ID: ${id}`);
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    console.log(`✅ Found booking: ${result.rows[0].booking_code}`);
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    console.error(`❌ Failed to fetch booking ${req.params.id}:`, error);
    res.status(500).json(handleApiError(error, 'Failed to fetch booking'));
  }
});

// Get booking by code
router.get('/code/:code', async (req, res: express.Response<ApiResponse<Booking>>) => {
  try {
    const { code } = req.params;
    console.log(`🔍 Fetching booking by code: ${code}`);
    
    const result = await pool.query(
      `SELECT b.*, r.name as route_name, r.start_point, r.end_point,
              bus.license_plate
       FROM bookings b
       LEFT JOIN routes r ON b.route_id = r.id
       LEFT JOIN buses bus ON b.bus_id = bus.id
       WHERE b.booking_code = $1`,
      [code]
    );
    
    if (result.rows.length === 0) {
      console.log(`❌ Booking not found with code: ${code}`);
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    console.log(`✅ Found booking with code: ${code}`);
    res.json(successResponse(result.rows[0]));
  } catch (error) {
    console.error(`❌ Failed to fetch booking by code ${req.params.code}:`, error);
    res.status(500).json(handleApiError(error, 'Failed to fetch booking'));
  }
});

// Create new pending booking
router.post('/', async (req, res: express.Response<ApiResponse<Booking>>) => {
  const client = await pool.connect();
  
  try {
    const { route_id, travel_time } = req.body;
    
    console.log('📥 Received booking request:', { 
      route_id, 
      travel_time
    });
    
    // Validate required fields
    if (!route_id || !travel_time) {
      const missingFields = [];
      if (!route_id) missingFields.push('route_id');
      if (!travel_time) missingFields.push('travel_time');
      
      console.log(`❌ Missing required fields: ${missingFields.join(', ')}`);
      return res.status(400).json(errorResponse(`Missing required fields: ${missingFields.join(', ')}`));
    }

    // Validate travel_time format
    const travelTime = new Date(travel_time);
    if (isNaN(travelTime.getTime())) {
      console.log(`❌ Invalid travel_time format: ${travel_time}`);
      return res.status(400).json(errorResponse('Invalid travel_time format. Use ISO 8601 format.'));
    }

    // Check if travel time is in the future
    if (travelTime <= new Date()) {
      console.log(`❌ Travel time must be in the future: ${travel_time}`);
      return res.status(400).json(errorResponse('Travel time must be in the future'));
    }

    await client.query('BEGIN');

    // 1. Get route fare and validate route exists
    console.log(`🔍 Looking up route: ${route_id}`);
    const routeResult = await client.query(
      'SELECT id, name, base_fare, start_point, end_point FROM routes WHERE id = $1',
      [route_id]
    );
    
    console.log('📊 Route query result:', routeResult.rows);
    
    if (routeResult.rows.length === 0) {
      console.log(`❌ Invalid route ID: ${route_id}`);
      await client.query('ROLLBACK');
      return res.status(400).json(errorResponse(`Invalid route ID: ${route_id}. Route not found in database.`));
    }
    
    const route = routeResult.rows[0];
    const fare = route.base_fare;
    console.log(`💰 Using route fare for "${route.name}": R${fare}`);

    // 2. Find an available bus for this route - FIXED: using correct table alias
    console.log(`🚌 Finding available bus for route: ${route_id}`);
    const busResult = await client.query(
      `SELECT id, license_plate, capacity
       FROM buses 
       WHERE is_active = true 
         AND maintenance_status = 'ok'
         AND (current_route_id = $1 OR current_route_id IS NULL)
       ORDER BY id
       LIMIT 1`,
      [route_id]
    );

    let busId: string;
    if (busResult.rows.length === 0) {
      console.log(`⚠️ No specific bus found for route, using any available bus`);
      // Fallback: get any active bus
      const fallbackBusResult = await client.query(
        `SELECT id, license_plate FROM buses 
         WHERE is_active = true AND maintenance_status = 'ok'
         LIMIT 1`
      );
      
      if (fallbackBusResult.rows.length === 0) {
        console.log(`❌ No available buses at all`);
        await client.query('ROLLBACK');
        return res.status(400).json(errorResponse('No available buses. Please try again later.'));
      }
      
      busId = fallbackBusResult.rows[0].id;
      console.log(`✅ Using fallback bus: ${fallbackBusResult.rows[0].license_plate} (ID: ${busId})`);
    } else {
      busId = busResult.rows[0].id;
      console.log(`✅ Found available bus: ${busResult.rows[0].license_plate} (ID: ${busId})`);
    }

    // 3. Generate unique booking code
    const bookingCode = generateBookingCode();
    console.log(`🎫 Generated booking code: ${bookingCode}`);

    // 4. Create pending booking in database (no user_id since we'll capture personal info during payment)
    console.log('💾 Creating pending booking in database...');
    const bookingResult = await client.query(
      `INSERT INTO bookings (
        route_id, bus_id, booking_code, travel_time, 
        fare_amount, status, payment_status
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7) 
      RETURNING *`,
      [
        route_id, 
        busId, 
        bookingCode, 
        travel_time, 
        fare,
        'pending',  // status - will be confirmed after payment
        'pending'   // payment_status
      ]
    );
    
    const booking = bookingResult.rows[0];
    console.log(`✅ Pending booking created successfully: ${booking.id}`);

    // 5. Generate QR code
    console.log('📱 Generating QR code...');
    const qrCode = await generateQRCode(bookingCode);
    await client.query(
      'UPDATE bookings SET qr_code_data = $1 WHERE id = $2',
      [qrCode, booking.id]
    );

    // 6. Fetch complete booking details
    const completeBookingResult = await client.query(
      `SELECT b.*, r.name as route_name, r.start_point, r.end_point,
              bus.license_plate
       FROM bookings b
       LEFT JOIN routes r ON b.route_id = r.id
       LEFT JOIN buses bus ON b.bus_id = bus.id
       WHERE b.id = $1`,
      [booking.id]
    );

    const completeBooking = completeBookingResult.rows[0];
    
    await client.query('COMMIT');
    
    console.log(`🎉 Pending booking created: ${bookingCode}`);
    
    res.status(201).json(successResponse(completeBooking, 'Pending booking created successfully. Complete payment to confirm.'));
    
  } catch (error: any) {
    await client.query('ROLLBACK');
    
    // Show actual error details
    console.error('❌ Booking creation failed - FULL ERROR:', error);
    console.error('❌ Error details:', {
      message: error.message,
      code: error.code,
      detail: error.detail,
      constraint: error.constraint,
      table: error.table,
      column: error.column
    });
    
    // Return the actual error details
    res.status(500).json({
      success: false,
      error: 'Booking creation failed',
      details: {
        message: error.message,
        code: error.code,
        constraint: error.constraint,
        table: error.table,
        column: error.column
      }
    });
  } finally {
    client.release();
  }
});

// Update booking status
router.patch('/:id/status', async (req, res: express.Response<ApiResponse<Booking>>) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    console.log(`🔄 Updating booking status: ${id} -> ${status}`);
    
    if (!['pending', 'confirmed', 'completed', 'cancelled'].includes(status)) {
      console.log(`❌ Invalid status: ${status}`);
      return res.status(400).json(errorResponse('Invalid status. Must be: pending, confirmed, completed, or cancelled'));
    }
    
    const result = await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    
    if (result.rows.length === 0) {
      console.log(`❌ Booking not found for status update: ${id}`);
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    console.log(`✅ Booking status updated: ${id} -> ${status}`);
    res.json(successResponse(result.rows[0], 'Booking status updated'));
  } catch (error) {
    console.error(`❌ Failed to update booking status ${req.params.id}:`, error);
    res.status(500).json(handleApiError(error, 'Failed to update booking status'));
  }
});

// Update booking payment status
router.patch('/:id/payment-status', async (req, res: express.Response<ApiResponse<Booking>>) => {
  try {
    const { id } = req.params;
    const { payment_status, user_id } = req.body;
    
    console.log(`🔄 Updating booking payment status: ${id} -> ${payment_status}`);
    
    if (!['pending', 'paid', 'failed', 'refunded'].includes(payment_status)) {
      console.log(`❌ Invalid payment status: ${payment_status}`);
      return res.status(400).json(errorResponse('Invalid payment status. Must be: pending, paid, failed, or refunded'));
    }
    
    let query = 'UPDATE bookings SET payment_status = $1';
    let params: any[] = [payment_status];
    
    // If payment is successful and user_id is provided, update user_id and status
    if (payment_status === 'paid' && user_id) {
      query += ', user_id = $2, status = $3';
      params.push(user_id, 'confirmed');
    } else if (payment_status === 'paid') {
      query += ', status = $2';
      params.push('confirmed');
    }
    
    query += ' WHERE id = $' + (params.length + 1) + ' RETURNING *';
    params.push(id);
    
    const result = await pool.query(query, params);
    
    if (result.rows.length === 0) {
      console.log(`❌ Booking not found for payment status update: ${id}`);
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    console.log(`✅ Booking payment status updated: ${id} -> ${payment_status}`);
    res.json(successResponse(result.rows[0], 'Booking payment status updated'));
  } catch (error) {
    console.error(`❌ Failed to update booking payment status ${req.params.id}:`, error);
    res.status(500).json(handleApiError(error, 'Failed to update booking payment status'));
  }
});

// Delete booking
router.delete('/:id', async (req, res: express.Response<ApiResponse>) => {
  try {
    const { id } = req.params;
    console.log(`🗑️ Deleting booking: ${id}`);
    
    const result = await pool.query(
      'DELETE FROM bookings WHERE id = $1 RETURNING id',
      [id]
    );
    
    if (result.rows.length === 0) {
      console.log(`❌ Booking not found for deletion: ${id}`);
      return res.status(404).json(errorResponse('Booking not found'));
    }
    
    console.log(`✅ Booking deleted: ${id}`);
    res.json(successResponse(null, 'Booking deleted successfully'));
  } catch (error) {
    console.error(`❌ Failed to delete booking ${req.params.id}:`, error);
    res.status(500).json(handleApiError(error, 'Failed to delete booking'));
  }
});

export default router;