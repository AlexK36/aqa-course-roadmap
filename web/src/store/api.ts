import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type {
  AdminContent,
  AdminUser,
  AnswerResult,
  CourseModule,
  Roadmap,
  RunResult,
  Solution,
  User,
  UserProgress,
} from '../types/api';

export const api = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: '',
    credentials: 'include',
  }),
  tagTypes: ['Me', 'Roadmap', 'Module', 'AdminUsers', 'AdminUser', 'AdminContent'],
  endpoints: (build) => ({
    getMe: build.query<{ user: User }, void>({
      query: () => '/api/auth/me',
      providesTags: ['Me'],
    }),
    login: build.mutation<{ user: User }, { username: string; password: string }>({
      query: (body) => ({ url: '/api/auth/login', method: 'POST', body }),
      invalidatesTags: ['Me', 'Roadmap', 'Module'],
    }),
    logout: build.mutation<{ ok: boolean }, void>({
      query: () => ({ url: '/api/auth/logout', method: 'POST' }),
      invalidatesTags: ['Me', 'Roadmap', 'Module'],
    }),
    getRoadmap: build.query<Roadmap, void>({
      query: () => '/api/roadmap',
      providesTags: ['Roadmap'],
    }),
    getModule: build.query<{ module: CourseModule }, string>({
      query: (moduleId) => `/api/modules/${moduleId}`,
      providesTags: (_result, _error, moduleId) => [{ type: 'Module', id: moduleId }],
    }),
    answerQuestion: build.mutation<AnswerResult, { taskId: string; selected: number[] }>({
      query: ({ taskId, selected }) => ({
        url: `/api/tasks/${taskId}/answer`,
        method: 'POST',
        body: { selected },
      }),
      invalidatesTags: ['Roadmap', 'Module'],
    }),
    runPractice: build.mutation<
      RunResult,
      { taskId: string; files: Array<{ name: string; content: string }> }
    >({
      query: ({ taskId, files }) => ({
        url: `/api/tasks/${taskId}/run`,
        method: 'POST',
        body: { files },
      }),
      invalidatesTags: ['Roadmap', 'Module'],
    }),
    getSolution: build.query<{ solution: Solution; penalised: boolean }, string>({
      query: (taskId) => `/api/tasks/${taskId}/solution`,
    }),
    getAdminUsers: build.query<{ users: AdminUser[] }, void>({
      query: () => '/api/admin/users',
      providesTags: ['AdminUsers'],
    }),
    getAdminContent: build.query<AdminContent, void>({
      query: () => '/api/admin/content',
      providesTags: ['AdminContent'],
    }),
    createUser: build.mutation<
      { id: number },
      { username: string; displayName: string; role: string; password: string }
    >({
      query: (body) => ({ url: '/api/admin/users', method: 'POST', body }),
      invalidatesTags: ['AdminUsers'],
    }),
    getUserProgress: build.query<UserProgress, number>({
      query: (userId) => `/api/admin/users/${userId}/progress`,
      providesTags: (_result, _error, userId) => [{ type: 'AdminUser', id: userId }],
    }),
    revealSolution: build.mutation<
      { ok: boolean },
      { userId: number; taskId: string; reason: string }
    >({
      query: ({ userId, taskId, reason }) => ({
        url: `/api/admin/users/${userId}/reveal/${taskId}`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: 'AdminUser', id: userId },
        'AdminUsers',
      ],
    }),
  }),
});

export const {
  useGetMeQuery,
  useLoginMutation,
  useLogoutMutation,
  useGetRoadmapQuery,
  useGetModuleQuery,
  useAnswerQuestionMutation,
  useRunPracticeMutation,
  useLazyGetSolutionQuery,
  useGetAdminUsersQuery,
  useGetAdminContentQuery,
  useCreateUserMutation,
  useGetUserProgressQuery,
  useRevealSolutionMutation,
} = api;
