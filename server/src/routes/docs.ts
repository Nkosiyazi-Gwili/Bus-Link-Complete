// server/src/routes/docs.ts
import express from 'express';

const router = express.Router();

router.get('/', (req, res) => {
  res.json({
    message: 'BusLink API Documentation',
    version: '1.0.0',
    endpoints: {
      users: {
        'GET /api/users': 'Get all users',
        'GET /api/users/:id': 'Get user by ID',
        'POST /api/users': 'Create new user',
        'PUT /api/users/:id': 'Update user'
      },
      routes: {
        'GET /api/routes': 'Get all routes',
        'GET /api/routes/:id': 'Get route by ID',
        'POST /api/routes': 'Create new route',
        'PUT /api/routes/:id': 'Update route'
      },
      bookings: {
        'GET /api/bookings': 'Get all bookings',
        'GET /api/bookings/:id': 'Get booking by ID',
        'GET /api/bookings/code/:code': 'Get booking by code',
        'POST /api/bookings': 'Create new booking',
        'PATCH /api/bookings/:id/status': 'Update booking status'
      },
      tracking: {
        'POST /api/tracking/location': 'Update bus location',
        'GET /api/tracking/bus/:busId/current': 'Get current bus location',
        'GET /api/tracking/bus/:busId/history': 'Get bus location history'
      },
      analytics: {
        'GET /api/analytics/dashboard': 'Get dashboard statistics',
        'GET /api/analytics/revenue-trends': 'Get revenue trends'
      }
    }
  });
});

export default router;