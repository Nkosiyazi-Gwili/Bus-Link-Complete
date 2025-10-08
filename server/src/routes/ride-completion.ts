import express from 'express';
import { pool } from '../config/database';

const router = express.Router();

// Complete a ride
router.post('/complete', async (req, res) => {
  const { bookingId, feedback, donationAmount, donationCharity, sensorCount } = req.body;

  try {
    // Start transaction
    await pool.query('BEGIN');

    // 1. Update booking status
    await pool.query(
      'UPDATE bookings SET completion_status = $1, completed_at = CURRENT_TIMESTAMP WHERE id = $2',
      ['completed', bookingId]
    );

    // 2. Record ride completion
    const completionResult = await pool.query(
      `INSERT INTO ride_completions 
       (booking_id, rider_feedback, donation_amount, donation_charity, sensor_passenger_count) 
       VALUES ($1, $2, $3, $4, $5) 
       RETURNING *`,
      [bookingId, feedback, donationAmount, donationCharity, sensorCount]
    );

    // 3. If donation was made, record it in payments table
    if (donationAmount && donationAmount > 0) {
      await pool.query(
        `INSERT INTO payments (booking_id, amount, payment_method, status, user_id, metadata)
         SELECT $1, $2, 'donation', 'completed', user_id, $3
         FROM bookings WHERE id = $1`,
        [bookingId, donationAmount, JSON.stringify({ charity: donationCharity, type: 'ride_completion_donation' })]
      );
    }

    await pool.query('COMMIT');

    const completion = completionResult.rows[0];
    
    // Send notification (you can integrate with your notification service)
    await sendRideCompletionNotification(bookingId, feedback, donationAmount);

    res.json({
      success: true,
      message: 'Ride completed successfully',
      data: { completion }
    });

  } catch (error) {
    await pool.query('ROLLBACK');
    console.error('Ride completion error:', error);
    res.status(500).json({ success: false, error: 'Failed to complete ride' });
  }
});

// Get available charities
router.get('/charities', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, description FROM charities WHERE is_active = true ORDER BY name'
    );
    
    res.json({
      success: true,
      data: { charities: result.rows }
    });
  } catch (error) {
    console.error('Charities fetch error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch charities' });
  }
});

// Get ride completion analytics for operator dashboard
router.get('/analytics', async (req, res) => {
  try {
    const { period = 'today' } = req.query;

    // Today's completions
    const todayResult = await pool.query(
      `SELECT COUNT(*) as completed_rides, 
              COALESCE(SUM(donation_amount), 0) as total_donations,
              AVG(rider_feedback) as avg_rating
       FROM ride_completions 
       WHERE DATE(completion_time) = CURRENT_DATE`
    );

    // Recent completions with details
    const recentCompletions = await pool.query(
      `SELECT rc.*, 
              b.booking_code,
              u.first_name, 
              u.last_name,
              r.name as route_name
       FROM ride_completions rc
       JOIN bookings b ON rc.booking_id = b.id
       JOIN users u ON b.user_id = u.id
       JOIN routes r ON b.route_id = r.id
       ORDER BY rc.completion_time DESC 
       LIMIT 10`
    );

    res.json({
      success: true,
      data: {
        today: todayResult.rows[0],
        recentCompletions: recentCompletions.rows
      }
    });

  } catch (error) {
    console.error('Analytics fetch error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch analytics' });
  }
});

// Helper function to send notifications
async function sendRideCompletionNotification(bookingId: string, feedback: number, donationAmount: number) {
  // This would integrate with your notification system (SMS, push, etc.)
  console.log(`Ride completion notification sent for booking ${bookingId}`);
  console.log(`Feedback: ${feedback}/5, Donation: R${donationAmount || 0}`);
  
  // Example integration:
  // await smsService.send(phoneNumber, `Thank you for riding with BusLink! Rate your trip: ${feedback}/5`);
}

export default router;