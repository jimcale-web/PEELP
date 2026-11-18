import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../test/server';
import StudentQuizzes from './StudentQuizzes';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'student-1', role: 'STUDENT', name: 'Student' },
    isLoading: false,
  }),
}));

const coursesUrl = 'http://localhost:5000/api/student/courses';
const sectionsUrl = 'http://localhost:5000/api/student/courses/course-1/sections';

const courseSections = {
  hasAccess: true,
  canTrackProgress: true,
  canViewQuizzes: true,
  completedLessonIds: ['lesson-1'],
  sections: [
    {
      id: 'section-1',
      title: 'Getting Started',
      lessons: [{ id: 'lesson-1' }],
      locked: false,
      quiz: {
        id: 'quiz-1',
        title: 'Python Basics Check',
        passingScore: 70,
        questionCount: 3,
        passed: false,
        bestScore: null,
        attempts: 0,
      },
    },
  ],
};

function renderStudentQuizzes() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <StudentQuizzes />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('StudentQuizzes', () => {
  it('lists section quizzes with direct links to take them', async () => {
    server.use(
      http.get(coursesUrl, () => HttpResponse.json({
        courses: [{ id: 'course-1', title: 'Introduction to Python' }],
      })),
      http.get(sectionsUrl, () => HttpResponse.json(courseSections)),
    );

    renderStudentQuizzes();

    expect(await screen.findByRole('heading', { name: 'Python Basics Check' })).toBeInTheDocument();
    expect(screen.getByText('Introduction to Python')).toBeInTheDocument();
    expect(screen.getByText('Getting Started')).toBeInTheDocument();
    expect(screen.getByText('3 questions')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Introduction to Python' }))
      .toContainElement(screen.getByRole('heading', { name: 'Python Basics Check' }));
    expect(screen.getByRole('link', { name: 'Take quiz' }))
      .toHaveAttribute('href', '/student/course/course-1/section/section-1/quiz');
  });

  it('shows why a quiz is unavailable until lessons are completed', async () => {
    server.use(
      http.get(coursesUrl, () => HttpResponse.json({
        courses: [{ id: 'course-1', title: 'Introduction to Python' }],
      })),
      http.get(sectionsUrl, () => HttpResponse.json({
        ...courseSections,
        completedLessonIds: [],
      })),
    );

    renderStudentQuizzes();

    expect(await screen.findByText('Complete this section’s lessons first')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Take quiz' })).not.toBeInTheDocument();
  });

  it('filters quizzes by course, section, or quiz title', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(coursesUrl, () => HttpResponse.json({
        courses: [{ id: 'course-1', title: 'Introduction to Python' }],
      })),
      http.get(sectionsUrl, () => HttpResponse.json(courseSections)),
    );

    renderStudentQuizzes();
    await screen.findByRole('heading', { name: 'Python Basics Check' });

    await user.type(screen.getByRole('searchbox', { name: 'Search quizzes' }), 'missing');

    expect(screen.getByText('No quizzes match your search')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Python Basics Check' })).not.toBeInTheDocument();
  });

  it('does not list quizzes outside the student’s enrolled category', async () => {
    server.use(
      http.get(coursesUrl, () => HttpResponse.json({
        courses: [{ id: 'course-1', title: 'Introduction to Python' }],
      })),
      http.get(sectionsUrl, () => HttpResponse.json({
        ...courseSections,
        canViewQuizzes: false,
      })),
    );

    renderStudentQuizzes();

    expect(await screen.findByText('No quizzes yet')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Python Basics Check' })).not.toBeInTheDocument();
  });
});
