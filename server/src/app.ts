// server/src/app.ts
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

// Import routes
import usersRoutes from './routes/users';
import busesRoutes from './routes/buses';
import routesRoutes from './routes/routes';
import bookingsRoutes from './routes/bookings';
import trackingRoutes from './routes/tracking';
import rideRoutes from './routes/rides';
import analyticsRoutes from './routes/analytics';
import ussdRoutes from './routes/ussd';
import rideCompletionRoutes from './routes/ride-completion';

// ADMIN ROUTES - Import them properly
import adminRoutes from './routes/admin';
// Import auth routes directly as fallback
import adminAuthRoutes from './routes/admin/auth';

import { pool, testConnection } from './config/database';
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: 'Too many requests from this IP, please try again later.'
});

// CORS Configuration
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3002'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

app.options('*', cors());

// Middleware
app.use(limiter);
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));
app.use(compression());
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Debug middleware to log all incoming requests
app.use((req, res, next) => {
  console.log(`📍 ${req.method} ${req.originalUrl}`);
  next();
});

// API Routes
app.use('/api/users', usersRoutes);
app.use('/api/buses', busesRoutes);
app.use('/api/routes', routesRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/api/tracking', trackingRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/ussd', ussdRoutes);
app.use('/api/ride-completion', rideCompletionRoutes);

// ADMIN ROUTES - With proper error handling and fallback
console.log('🔄 Setting up admin routes...');

// Try to use the main admin router
try {
  if (adminRoutes && typeof adminRoutes === 'function') {
    app.use('/api/admin', adminRoutes);
    console.log('✅ Main admin routes mounted');
  } else {
    console.log('❌ Main admin router not available, using direct routes');
  }
} catch (error) {
  console.log('❌ Main admin routes failed:', error.message);
}

// ALWAYS mount auth routes directly to ensure they work
try {
  if (adminAuthRoutes && typeof adminAuthRoutes === 'function') {
    app.use('/api/admin/auth', adminAuthRoutes);
    console.log('✅ Admin auth routes mounted directly');
  } else {
    console.log('❌ Admin auth router not available, creating fallback routes');
    
    // Fallback login endpoint
    app.post('/api/admin/auth/login', async (req, res) => {
      console.log('✅ FALLBACK LOGIN ENDPOINT HIT!');
      
      const { username, email, password } = req.body;
      console.log('🔐 Login attempt:', { username, email });

      try {
        if ((!username && !email) || !password) {
          return res.status(400).json({
            success: false,
            error: 'Username/email and password are required'
          });
        }

        const identifier = username || email;
        
        // Find admin user
        const result = await pool.query(
          `SELECT id, username, email, password_hash, role, is_active, permissions
           FROM admin_users 
           WHERE username = $1 OR email = $1`,
          [identifier]
        );

        console.log('📊 Users found:', result.rows.length);

        if (result.rows.length === 0) {
          return res.status(401).json({
            success: false,
            error: 'Invalid credentials'
          });
        }

        const admin = result.rows[0];
        console.log('✅ User found:', admin.username);

        if (!admin.is_active) {
          return res.status(401).json({
            success: false,
            error: 'Account is deactivated'
          });
        }

        // Compare password
        console.log('🔑 Comparing password...');
        const isValidPassword = await bcrypt.compare(password, admin.password_hash);
        console.log('🔑 Password valid:', isValidPassword);
        
        if (!isValidPassword) {
          return res.status(401).json({
            success: false,
            error: 'Invalid credentials'
          });
        }

        // Generate token
        const token = jwt.sign(
          { 
            adminId: admin.id, 
            username: admin.username,
            role: admin.role 
          },
          process.env.JWT_SECRET || 'buslink-secret-key-2024',
          { expiresIn: '24h' }
        );

        console.log('🎉 Login successful for:', admin.username);

        res.json({
          success: true,
          message: 'Login successful',
          data: {
            token,
            admin: {
              id: admin.id,
              username: admin.username,
              email: admin.email,
              role: admin.role,
              permissions: admin.permissions
            }
          }
        });

      } catch (error) {
        console.error('💥 Login error:', error);
        res.status(500).json({
          success: false,
          error: 'Login failed'
        });
      }
    });

    // Fallback test endpoint
    app.get('/api/admin/auth/test', (req, res) => {
      res.json({ 
        message: 'Fallback admin auth endpoint is working!',
        timestamp: new Date().toISOString()
      });
    });

    console.log('✅ Fallback admin auth routes created');
  }
} catch (error) {
  console.log('💥 Admin auth routes setup failed:', error.message);
}

// Health check endpoint
app.get('/api/health', async (req, res) => {
  const dbStatus = await testConnection();
  
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    database: dbStatus ? 'connected' : 'demo-mode',
    environment: process.env.NODE_ENV || 'development'
  });
});

// Serve simple frontend for root route
app.get('/', (req, res) => {
  res.json({
    message: 'BusLink API Server',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      adminAuth: {
        test: 'GET /api/admin/auth/test',
        login: 'POST /api/admin/auth/login'
      }
    }
  });
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err.stack);
  
  if (err.type === 'validation_error') {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: err.errors
    });
  }
  
  res.status(500).json({
    success: false,
    error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler for API routes
app.use('/api/*', (req, res) => {
  console.log('404 - Requested URL not found:', req.originalUrl);
  res.status(404).json({
    success: false,
    error: 'API endpoint not found',
    requestedUrl: req.originalUrl,
    method: req.method
  });
});

app.listen(PORT, async () => {
  console.log(`🚀 BusLink server running on port ${PORT}`);
  console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🌐 Health check: http://localhost:${PORT}/api/health`);
  console.log(`🔧 CORS enabled for: http://localhost:3000, http://localhost:3001, http://localhost:3002`);
  console.log(`🔐 Admin auth: http://localhost:${PORT}/api/admin/auth/test`);
  
  await testConnection();
});

export default app;