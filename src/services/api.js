import axios from 'axios';

const API_URL = 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auth APIs
export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
};

// Book APIs
export const bookAPI = {
  getBooks: (params) => api.get('/books', { params }),
  searchBooks: (query) => api.get('/books/search', { params: { q: query } }),
  getBook: (id) => api.get(`/books/${id}`),
};

// Borrow APIs
export const borrowAPI = {
  getBorrows: (params) => api.get('/borrows', { params }),
  getBorrow: (id) => api.get(`/borrows/${id}`),
  createBorrow: (data) => api.post('/borrows', data),
  extendBorrow: (id) => api.patch(`/borrows/${id}/extend`),
  // NEW: Hủy phiếu mượn (chỉ khi status = pending)
  cancelBorrow: (id) => api.delete(`/borrows/${id}`),
};

export default api;