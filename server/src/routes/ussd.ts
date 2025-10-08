// server/src/routes/ussd.ts
import express from 'express';
import { pool } from '../config/database';
import { successResponse, errorResponse } from '../utils/apiHelpers';
import { generateBookingCode, buildIsoTravelTime } from '../utils/helpers';

const router = express.Router();

// USSD entry point
router.post('/', async (req, res) => {
  const { 
    msisdn, 
    sessionId, 
    userInput, 
    network, 
    serviceCode 
  } = req.body;

  console.log('📱 USSD Request:', { msisdn, sessionId, userInput, network });

  try {
    // Clean MSISDN format (remove country code if needed)
    const cleanMsisdn = formatMsisdn(msisdn);
    
    // Get or create USSD session
    const session = await getOrCreateSession(cleanMsisdn, sessionId, userInput);
    
    // Process user input and determine next menu
    const response = await processUssdInput(session, userInput, cleanMsisdn);
    
    // Update session with new state
    await updateSession(session.id, response.nextMenu, response.menuData, userInput);

    console.log('📱 USSD Response:', response);

    // Send USSD response
    res.set('Content-Type', 'text/plain');
    res.send(response.menuText);

  } catch (error) {
    console.error('❌ USSD processing error:', error);
    res.set('Content-Type', 'text/plain');
    res.send('END Sorry, service temporarily unavailable. Please try again later.');
  }
});

// Helper functions
async function getOrCreateSession(msisdn: string, sessionId: string, userInput: string) {
  // Check for existing active session
  const existingSession = await pool.query(
    `SELECT * FROM ussd_sessions 
     WHERE msisdn = $1 AND session_id = $2 AND is_active = true 
     AND expires_at > NOW()`,
    [msisdn, sessionId]
  );

  if (existingSession.rows.length > 0) {
    return existingSession.rows[0];
  }

  // Create new session
  const result = await pool.query(
    `INSERT INTO ussd_sessions (msisdn, session_id, current_menu, menu_data, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [msisdn, sessionId, 'main', {}, new Date(Date.now() + 5 * 60 * 1000)] // 5 minutes expiry
  );

  return result.rows[0];
}

async function processUssdInput(session: any, userInput: string, msisdn: string) {
  const currentMenu = session.current_menu;
  const menuData = session.menu_data || {};

  console.log('🔄 Processing USSD input:', { currentMenu, userInput, menuData });

  switch (currentMenu) {
    case 'main':
      return await handleMainMenu(userInput, msisdn);
    
    case 'book_ride':
      return await handleRouteSelection(userInput, menuData, msisdn);
    
    case 'select_time':
      return await handleTimeSelection(userInput, menuData, msisdn);
    
    case 'confirm_booking':
      return await handleBookingConfirmation(userInput, menuData, msisdn);
    
    case 'track_bus':
      return await handleTrackBus(userInput, msisdn);
    
    case 'my_bookings':
      return await handleMyBookings(userInput, msisdn);
    
    default:
      return {
        menuText: 'END Invalid menu state. Please start again.',
        nextMenu: 'main',
        menuData: {}
      };
  }
}

async function handleMainMenu(userInput: string, msisdn: string) {
  if (userInput === '1') {
    // Book a ride - show available routes
    const routes = await getAvailableRoutes();
    const routesList = routes.map((route: any, index: number) => 
      `${index + 1}. ${route.name} (R${route.base_fare})`
    ).join('\\n');
    
    return {
      menuText: `Select Route:\\n${routesList}\\n0. Back`,
      nextMenu: 'book_ride',
      menuData: { routes }
    };
  } else if (userInput === '2') {
    // Track bus
    return {
      menuText: 'Enter Booking Code:',
      nextMenu: 'track_bus',
      menuData: {}
    };
  } else if (userInput === '3') {
    // My bookings
    const bookings = await getUserBookings(msisdn);
    if (bookings.length === 0) {
      return {
        menuText: 'No recent bookings found.\\n0. Back',
        nextMenu: 'main',
        menuData: {}
      };
    }
    
    const bookingsList = bookings.slice(0, 3).map((booking: any, index: number) => 
      `${index + 1}. ${booking.route_name} - ${booking.booking_code}`
    ).join('\\n');
    
    return {
      menuText: `Your Recent Bookings:\\n${bookingsList}\\n0. Back`,
      nextMenu: 'my_bookings',
      menuData: { bookings }
    };
  } else if (userInput === '0') {
    return {
      menuText: 'END Thank you for using BusLink!',
      nextMenu: 'main',
      menuData: {}
    };
  } else {
    return {
      menuText: 'Welcome to BusLink!\\n1. Book a Ride\\n2. Track Bus\\n3. My Bookings\\n0. Exit',
      nextMenu: 'main',
      menuData: {}
    };
  }
}

async function handleRouteSelection(userInput: string, menuData: any, msisdn: string) {
  if (userInput === '0') {
    return {
      menuText: 'Welcome to BusLink!\\n1. Book a Ride\\n2. Track Bus\\n3. My Bookings\\n0. Exit',
      nextMenu: 'main',
      menuData: {}
    };
  }

  const routes = menuData.routes || [];
  const routeIndex = parseInt(userInput) - 1;

  if (routeIndex >= 0 && routeIndex < routes.length) {
    const selectedRoute = routes[routeIndex];
    const times = await getAvailableTimes(selectedRoute.id);
    
    const timesList = times.map((time: string, index: number) => 
      `${index + 1}. ${formatTimeForDisplay(time)}`
    ).join('\\n');

    return {
      menuText: `Select Time for ${selectedRoute.name}:\\n${timesList}\\n0. Back`,
      nextMenu: 'select_time',
      menuData: { ...menuData, selectedRoute, times }
    };
  } else {
    return {
      menuText: 'Invalid selection. Please try again.\\n0. Back',
      nextMenu: 'book_ride',
      menuData
    };
  }
}

async function handleTimeSelection(userInput: string, menuData: any, msisdn: string) {
  if (userInput === '0') {
    const routes = menuData.routes || [];
    const routesList = routes.map((route: any, index: number) => 
      `${index + 1}. ${route.name} (R${route.base_fare})`
    ).join('\\n');
    
    return {
      menuText: `Select Route:\\n${routesList}\\n0. Back`,
      nextMenu: 'book_ride',
      menuData: { routes: menuData.routes }
    };
  }

  const times = menuData.times || [];
  const timeIndex = parseInt(userInput) - 1;

  if (timeIndex >= 0 && timeIndex < times.length) {
    const selectedTime = times[timeIndex];
    const selectedRoute = menuData.selectedRoute;
    
    return {
      menuText: `Confirm Booking:\\nRoute: ${selectedRoute.name}\\nTime: ${formatTimeForDisplay(selectedTime)}\\nFare: R${selectedRoute.base_fare}\\n1. Confirm\\n2. Cancel`,
      nextMenu: 'confirm_booking',
      menuData: { ...menuData, selectedTime }
    };
  } else {
    return {
      menuText: 'Invalid selection. Please try again.\\n0. Back',
      nextMenu: 'select_time',
      menuData
    };
  }
}

async function handleBookingConfirmation(userInput: string, menuData: any, msisdn: string) {
  if (userInput === '1') {
    // Confirm booking
    try {
      const booking = await createUssdBooking(menuData, msisdn);
      
      // Send SMS confirmation
      await sendSmsConfirmation(msisdn, booking);
      
      return {
        menuText: `Booking Confirmed!\\nCode: ${booking.booking_code}\\nRoute: ${menuData.selectedRoute.name}\\nTime: ${formatTimeForDisplay(menuData.selectedTime)}\\nShow code to driver.\\nThank you!`,
        nextMenu: 'main',
        menuData: {}
      };
    } catch (error) {
      console.error('Booking creation error:', error);
      return {
        menuText: 'END Sorry, booking failed. Please try again.',
        nextMenu: 'main',
        menuData: {}
      };
    }
  } else if (userInput === '2' || userInput === '0') {
    return {
      menuText: 'Welcome to BusLink!\\n1. Book a Ride\\n2. Track Bus\\n3. My Bookings\\n0. Exit',
      nextMenu: 'main',
      menuData: {}
    };
  } else {
    return {
      menuText: 'Invalid selection. Please try again.\\n0. Back',
      nextMenu: 'confirm_booking',
      menuData
    };
  }
}

async function handleTrackBus(userInput: string, msisdn: string) {
  if (!userInput) {
    return {
      menuText: 'Enter Booking Code:',
      nextMenu: 'track_bus',
      menuData: {}
    };
  }

  const booking = await getBookingByCode(userInput);
  if (!booking) {
    return {
      menuText: 'END Booking not found. Please check code.',
      nextMenu: 'main',
      menuData: {}
    };
  }

  const status = getBookingStatusText(booking.status);
  return {
    menuText: `Booking: ${booking.booking_code}\\nRoute: ${booking.route_name}\\nStatus: ${status}\\nTime: ${formatTimeForDisplay(booking.travel_time)}\\n0. Back`,
    nextMenu: 'main',
    menuData: {}
  };
}

async function handleMyBookings(userInput: string, msisdn: string) {
  if (userInput === '0') {
    return {
      menuText: 'Welcome to BusLink!\\n1. Book a Ride\\n2. Track Bus\\n3. My Bookings\\n0. Exit',
      nextMenu: 'main',
      menuData: {}
    };
  }
  
  // For simplicity, always return to main menu after viewing bookings
  return {
    menuText: 'Welcome to BusLink!\\n1. Book a Ride\\n2. Track Bus\\n3. My Bookings\\n0. Exit',
    nextMenu: 'main',
    menuData: {}
  };
}

// Database helper functions
async function getAvailableRoutes() {
  const result = await pool.query(
    `SELECT id, name, base_fare, start_point, end_point 
     FROM routes 
     WHERE is_active = true 
     ORDER BY name`
  );
  return result.rows;
}

async function getAvailableTimes(routeId: string) {
  // Return fixed times for demo - in production, query bus_schedules
  return ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
}

async function getUserBookings(msisdn: string) {
  const result = await pool.query(
    `SELECT b.booking_code, r.name as route_name, b.travel_time, b.status
     FROM bookings b
     LEFT JOIN routes r ON b.route_id = r.id
     LEFT JOIN users u ON b.user_id = u.id
     WHERE u.phone_number = $1
     ORDER BY b.created_at DESC
     LIMIT 3`,
    [msisdn]
  );
  return result.rows;
}

async function getBookingByCode(bookingCode: string) {
  const result = await pool.query(
    `SELECT b.*, r.name as route_name
     FROM bookings b
     LEFT JOIN routes r ON b.route_id = r.id
     WHERE b.booking_code = $1`,
    [bookingCode]
  );
  return result.rows[0];
}

async function createUssdBooking(menuData: any, msisdn: string) {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');

    // Find or create user
    let userResult = await client.query(
      'SELECT id FROM users WHERE phone_number = $1',
      [msisdn]
    );

    let userId: string;
    if (userResult.rows.length > 0) {
      userId = userResult.rows[0].id;
    } else {
      // Create minimal user with just phone number
      userResult = await client.query(
        `INSERT INTO users (phone_number, first_name, last_name) 
         VALUES ($1, $2, $3) 
         RETURNING id`,
        [msisdn, 'USSD', 'User']
      );
      userId = userResult.rows[0].id;
    }

    // Get available bus
    const busResult = await client.query(
      `SELECT id FROM buses 
       WHERE is_active = true 
       AND maintenance_status = 'ok'
       LIMIT 1`
    );

    if (busResult.rows.length === 0) {
      throw new Error('No available buses');
    }

    const busId = busResult.rows[0].id;
    const travelTime = buildIsoTravelTime(new Date(), menuData.selectedTime);
    const bookingCode = generateBookingCode();

    // Create booking
    const bookingResult = await client.query(
      `INSERT INTO bookings (
        user_id, route_id, bus_id, booking_code, travel_time, 
        fare_amount, status, payment_status, booking_source
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) 
      RETURNING *`,
      [
        userId,
        menuData.selectedRoute.id,
        busId,
        bookingCode,
        travelTime,
        menuData.selectedRoute.base_fare,
        'confirmed',
        'pending', // USSD bookings require cash payment
        'ussd'
      ]
    );

    await client.query('COMMIT');
    return bookingResult.rows[0];

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function updateSession(sessionId: string, nextMenu: string, menuData: any, userInput: string) {
  await pool.query(
    `UPDATE ussd_sessions 
     SET current_menu = $1, menu_data = $2, updated_at = CURRENT_TIMESTAMP
     WHERE id = $3`,
    [nextMenu, menuData, sessionId]
  );
}

// Utility functions
function formatMsisdn(msisdn: string): string {
  // Convert to E.164 format if needed
  let clean = msisdn.replace(/\D/g, '');
  if (clean.startsWith('0')) {
    clean = '+27' + clean.substring(1);
  } else if (!clean.startsWith('+')) {
    clean = '+' + clean;
  }
  return clean;
}

function formatTimeForDisplay(time: string): string {
  if (time.includes('T')) {
    // ISO format
    const date = new Date(time);
    return date.toLocaleTimeString('en-ZA', { 
      hour: '2-digit', 
      minute: '2-digit',
      hour12: false 
    });
  }
  return time; // Already in HH:MM format
}

function getBookingStatusText(status: string): string {
  const statusMap: { [key: string]: string } = {
    'pending': 'Pending',
    'confirmed': 'Confirmed',
    'completed': 'Completed',
    'cancelled': 'Cancelled'
  };
  return statusMap[status] || status;
}

// SMS Integration (placeholder - integrate with your SMS provider)
async function sendSmsConfirmation(msisdn: string, booking: any) {
  const message = `BusLink Booking Confirmed! 
Code: ${booking.booking_code}
Show this code to the driver.
Thank you for choosing BusLink!`;

  console.log(`📤 SMS to ${msisdn}: ${message}`);
  
  // TODO: Integrate with actual SMS provider like:
  // - Africa's Talking
  // - Twilio
  // - Clickatell
  // - MessageBird
  
  // Example with Africa's Talking:
  // await africastalking.SMS.send({
  //   to: msisdn,
  //   message: message
  // });
}

export default router;