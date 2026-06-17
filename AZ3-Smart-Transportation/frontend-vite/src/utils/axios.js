import axios from 'axios';

// Create axios instance with baseURL
const instance = axios.create({
    baseURL: import.meta.env.VITE_PUBLIC_URL || 'http://localhost:4000',
    withCredentials: true,
    timeout: 360000, // 25 second timeout
});

// Add response interceptor for error handling
instance.interceptors.response.use(
    (response) => {
        return response;
    },
    (error) => {
        if (error.response?.status === 401) {
            // Handle unauthorized access
            window.location.href = '/';
        }
        return Promise.reject(error);
    }
);

export default instance;
