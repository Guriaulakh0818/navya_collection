import axios, { AxiosInstance, AxiosResponse } from 'axios';

import {
  clearBharatShipTokenCache,
  getBharatShipToken,
} from '@/backend/services/shipping/bharatship-auth';
import { BHARATSHIP_CONFIG } from '@/shared/config/bharatship';

/**
 * Singleton Axios client for BharatShip APIs.
 * Automatically injects auth token on outbound calls and refreshes once on 401 Unauthorized.
 */
export const bharatshipClient: AxiosInstance = axios.create({
  baseURL: BHARATSHIP_CONFIG.baseUrl,
  timeout: BHARATSHIP_CONFIG.requestTimeoutMs,
  headers: {
    'Content-Type': 'application/json',
  },
});

bharatshipClient.interceptors.request.use(
  async (config) => {
    if (config.url?.includes(BHARATSHIP_CONFIG.endpoints.AUTH_TOKEN)) {
      return config;
    }

    const token = await getBharatShipToken();
    config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error),
);

bharatshipClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error) => {
    const originalRequest = error?.config;
    if (
      error?.response?.status === 401 &&
      originalRequest &&
      !originalRequest._bharatshipRetry &&
      !originalRequest.url?.includes(BHARATSHIP_CONFIG.endpoints.AUTH_TOKEN)
    ) {
      originalRequest._bharatshipRetry = true;
      clearBharatShipTokenCache();
      const freshToken = await getBharatShipToken(true);
      originalRequest.headers.Authorization = `Bearer ${freshToken}`;
      return bharatshipClient(originalRequest);
    }

    return Promise.reject(error);
  },
);
