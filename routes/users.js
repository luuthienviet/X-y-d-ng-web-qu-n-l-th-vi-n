const express = require('express');
const router = express.Router();
const {
  getUsers,
  getUser,
  updateUser,
  updateUserStatus
} = require('../controllers/userController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect); // Tất cả routes đều cần authentication

router.get('/', authorize('admin'), getUsers);
router.get('/:id', getUser);
router.put('/:id', updateUser);
router.patch('/:id/status', authorize('admin'), updateUserStatus);

module.exports = router;