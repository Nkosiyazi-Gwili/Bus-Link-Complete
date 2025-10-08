import express from 'express';

const router = express.Router();

// Admin routes placeholder
router.get('/dashboard', async (req, res) => {
  res.json({
    success: true,
    data: {
      message: 'Admin dashboard endpoint'
    }
  });
});

export default router;