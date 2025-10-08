// server/src/routes/admin/index.ts
import express from 'express';
import authRoutes from './auth';

const router = express.Router();

console.log('🔄 Loading admin auth routes...'); // Add this log

// Mount auth routes
router.use('/auth', authRoutes);

// Test route to verify the router is working
router.get('/test-router', (req, res) => {
  res.json({ message: 'Admin router is working!' });
});

export default router;