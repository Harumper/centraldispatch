import { AxiosResponse } from 'axios';

export type ApiResponse<T = unknown> = AxiosResponse<{
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
}>;

export type ApiListResponse<T> = AxiosResponse<T[]>;

export type ApiItemResponse<T> = AxiosResponse<T>;
