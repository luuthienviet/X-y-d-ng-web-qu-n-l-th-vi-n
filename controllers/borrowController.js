const Borrow = require('../models/Borrow');
const Book = require('../models/Book');
const User = require('../models/User');

// @desc    Lấy danh sách mượn sách
// @route   GET /api/borrows
// @access  Private
exports.getBorrows = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    
    let query = {};
    
    // Nếu là reader, chỉ xem mượn của mình
    if (req.user.role === 'reader') {
      query.userId = req.user.id;
    }
    
    if (status) {
      query.status = status;
    }

    const borrows = await Borrow.find(query)
      .populate('userId', 'fullName email phone')
      .populate('bookId', 'title author coverImage')
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .sort({ createdAt: -1 });

    const count = await Borrow.countDocuments(query);

    res.status(200).json({
      success: true,
      count: borrows.length,
      total: count,
      data: borrows
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Lấy chi tiết phiếu mượn
// @route   GET /api/borrows/:id
// @access  Private
exports.getBorrow = async (req, res) => {
  try {
    const borrow = await Borrow.findById(req.params.id)
      .populate('userId', 'fullName email phone address')
      .populate('bookId', 'title author category publisher coverImage');

    if (!borrow) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy phiếu mượn'
      });
    }

    // Kiểm tra quyền truy cập
    if (req.user.role === 'reader' && borrow.userId._id.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Không có quyền truy cập'
      });
    }

    res.status(200).json({
      success: true,
      data: borrow
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Đăng ký mượn sách
// @route   POST /api/borrows
// @access  Private/Reader
exports.createBorrow = async (req, res) => {
  try {
    const { bookId } = req.body;

    // Kiểm tra sách có tồn tại
    const book = await Book.findById(bookId);
    if (!book) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy sách'
      });
    }

    // Kiểm tra sách còn không
    if (book.available <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Sách đã hết, vui lòng chọn sách khác'
      });
    }

    // Kiểm tra user đã mượn sách này chưa trả
    const existingBorrow = await Borrow.findOne({
      userId: req.user.id,
      bookId,
      status: { $in: ['pending', 'approved', 'extended'] }
    });

    if (existingBorrow) {
      return res.status(400).json({
        success: false,
        message: 'Bạn đang mượn hoặc chờ duyệt sách này'
      });
    }

    //  Fix: Không set dueDate ở đây nữa — admin sẽ set khi duyệt
    const borrow = await Borrow.create({
      userId: req.user.id,
      bookId,
      borrowDate: new Date(),
      status: 'pending',
      extensionHistory: []
    });

    const populatedBorrow = await Borrow.findById(borrow._id)
      .populate('bookId', 'title author coverImage');

    res.status(201).json({
      success: true,
      message: 'Đăng ký mượn sách thành công, vui lòng chờ admin duyệt',
      data: populatedBorrow
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Mượn sách trực tiếp (Admin tạo tại thư viện)
// @route   POST /api/borrows/direct
// @access  Private/Admin
exports.createDirectBorrow = async (req, res) => {
  try {
    const { userId, bookId, borrowDays } = req.body;

    // Validate
    if (!userId || !bookId || !borrowDays) {
      return res.status(400).json({
        success: false,
        message: 'Thiếu thông tin bắt buộc (userId, bookId, borrowDays)'
      });
    }

    // Kiểm tra user tồn tại và active
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy người dùng'
      });
    }

    if (user.status !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Tài khoản người dùng đã bị khóa'
      });
    }

    if (user.role !== 'reader') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ có thể cho độc giả mượn sách'
      });
    }

    // Kiểm tra sách tồn tại
    const book = await Book.findById(bookId);
    if (!book) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy sách'
      });
    }

    // Kiểm tra sách còn không
    if (book.available <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Sách đã hết'
      });
    }

    // Kiểm tra user đã mượn sách này chưa trả
    const existingBorrow = await Borrow.findOne({
      userId,
      bookId,
      status: { $in: ['pending', 'approved', 'extended'] }
    });

    if (existingBorrow) {
      return res.status(400).json({
        success: false,
        message: 'Người dùng đang mượn hoặc chờ duyệt sách này'
      });
    }

    // Tính ngày trả
    const borrowDate = new Date();
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + parseInt(borrowDays));

    // Tạo borrow record với status = 'approved' luôn
    const borrow = await Borrow.create({
      userId,
      bookId,
      borrowDate,
      dueDate,
      status: 'approved',
      borrowType: 'direct', // Đánh dấu là mượn trực tiếp
      extensionHistory: []
    });

    // Giảm số lượng available của sách
    book.available -= 1;
    await book.save();

    // Populate để trả về đầy đủ thông tin
    const populatedBorrow = await Borrow.findById(borrow._id)
      .populate('userId', 'fullName email phone')
      .populate('bookId', 'title author coverImage');

    res.status(201).json({
      success: true,
      message: 'Mượn sách trực tiếp thành công',
      data: populatedBorrow
    });

  } catch (error) {
    console.error('Error in createDirectBorrow:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Hủy phiếu mượn (chỉ khi đang pending)
// @route   DELETE /api/borrows/:id
// @access  Private/Reader
exports.cancelBorrow = async (req, res) => {
  try {
    const borrow = await Borrow.findById(req.params.id);

    if (!borrow) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy phiếu mượn'
      });
    }

    // Kiểm tra quyền - chỉ người tạo mới được hủy
    if (borrow.userId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Không có quyền hủy phiếu mượn này'
      });
    }

    // Chỉ được hủy phiếu đang chờ duyệt
    if (borrow.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ có thể hủy phiếu mượn đang chờ duyệt'
      });
    }

    // Xóa phiếu mượn
    await Borrow.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Hủy phiếu mượn thành công'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Duyệt mượn sách
// @route   PATCH /api/borrows/:id/approve
// @access  Private/Admin
exports.approveBorrow = async (req, res) => {
  try {
    const borrow = await Borrow.findById(req.params.id);

    if (!borrow) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy phiếu mượn'
      });
    }

    if (borrow.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Phiếu mượn đã được xử lý'
      });
    }

    // Kiểm tra sách còn không
    const book = await Book.findById(borrow.bookId);
    if (book.available <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Sách đã hết'
      });
    }

    // Fix: Đọc borrowDays từ req.body, mặc định 7 nếu không truyền
    const { borrowDays = 7 } = req.body;

    // Fix: Tính dueDate từ hôm nay + borrowDays do admin chọn
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + Number(borrowDays));

    // Cập nhật trạng thái, borrowDate và dueDate
    borrow.status = 'approved';
    borrow.borrowDate = new Date();
    borrow.dueDate = dueDate;
    await borrow.save();

    book.available -= 1;
    await book.save();

    const populatedBorrow = await Borrow.findById(borrow._id)
      .populate('userId', 'fullName email')
      .populate('bookId', 'title author');

    res.status(200).json({
      success: true,
      message: 'Duyệt mượn sách thành công',
      data: populatedBorrow
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Trả sách
// @route   PATCH /api/borrows/:id/return
// @access  Private/Admin
exports.returnBorrow = async (req, res) => {
  try {
    const borrow = await Borrow.findById(req.params.id);

    if (!borrow) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy phiếu mượn'
      });
    }

    if (borrow.status === 'returned') {
      return res.status(400).json({
        success: false,
        message: 'Sách đã được trả'
      });
    }

    // Cập nhật trạng thái và tăng số lượng sách
    borrow.status = 'returned';
    borrow.returnDate = new Date();
    await borrow.save();

    const book = await Book.findById(borrow.bookId);
    book.available += 1;
    await book.save();

    res.status(200).json({
      success: true,
      message: 'Trả sách thành công',
      data: borrow
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Gia hạn sách (6 lần/tháng)
// @route   PATCH /api/borrows/:id/extend
// @access  Private/Reader
exports.extendBorrow = async (req, res) => {
  try {
    const borrow = await Borrow.findById(req.params.id);

    if (!borrow) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy phiếu mượn'
      });
    }

    // Kiểm tra quyền
    if (borrow.userId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Không có quyền gia hạn'
      });
    }

    // Kiểm tra trạng thái
    if (borrow.status !== 'approved' && borrow.status !== 'extended') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ có thể gia hạn sách đang mượn'
      });
    }

    // Kiểm tra đã quá hạn chưa
    if (new Date() > borrow.dueDate) {
      return res.status(400).json({
        success: false,
        message: 'Sách đã quá hạn, không thể gia hạn'
      });
    }

    // Tính số lần gia hạn trong tháng hiện tại
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();
    const MAX_EXTENSIONS_PER_MONTH = 6;

    // Đếm số lần gia hạn trong tháng hiện tại
    const extensionsThisMonth = (borrow.extensionHistory || []).filter(ext => {
      const extDate = new Date(ext.extendedAt);
      return extDate.getMonth() === currentMonth && extDate.getFullYear() === currentYear;
    }).length;

    if (extensionsThisMonth >= MAX_EXTENSIONS_PER_MONTH) {
      return res.status(400).json({
        success: false,
        message: `Đã hết lượt gia hạn trong tháng này (${MAX_EXTENSIONS_PER_MONTH}/${MAX_EXTENSIONS_PER_MONTH})`
      });
    }

    // Lưu thông tin gia hạn cũ
    const previousDueDate = new Date(borrow.dueDate);
    
    // Gia hạn thêm 7 ngày
    const newDueDate = new Date(borrow.dueDate.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Khởi tạo extensionHistory nếu chưa có
    if (!borrow.extensionHistory) {
      borrow.extensionHistory = [];
    }

    // Thêm vào lịch sử gia hạn
    borrow.extensionHistory.push({
      extendedAt: new Date(),
      previousDueDate: previousDueDate,
      newDueDate: newDueDate
    });

    // Cập nhật thông tin
    borrow.dueDate = newDueDate;
    borrow.extensionCount = (borrow.extensionCount || 0) + 1;
    borrow.status = 'extended';
    
    await borrow.save();

    const remainingExtensions = MAX_EXTENSIONS_PER_MONTH - extensionsThisMonth - 1;

    res.status(200).json({
      success: true,
      message: `Gia hạn thành công. Còn ${remainingExtensions} lượt gia hạn trong tháng này`,
      data: borrow
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
// backend/controllers/borrowController.js