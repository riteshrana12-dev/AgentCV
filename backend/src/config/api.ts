import axios from "axios";

const api = axios.create({
  baseURL: process.env.FASTAPI_HOST || "http://localhost:8000",
  withCredentials: true, // Include cookies in requests
  headers: process.env.WORKER_SECRET
    ? { "x-worker-secret": process.env.WORKER_SECRET }
    : {},
});

export default api;
