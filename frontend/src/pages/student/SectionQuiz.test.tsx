import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/server';
import SectionQuiz from './SectionQuiz';

const quizResponse = {
  quiz: {
    id: 'quiz-1',
    title: 'Foundations Check',
    passingScore: 70,
    questions: [
      {
        id: 'question-mc',
        type: 'MULTIPLE_CHOICE' as const,
        prompt: 'Which answer is correct?',
        options: [
          { id: 'option-wrong', text: 'Not this one' },
          { id: 'option-correct', text: 'This one' },
        ],
      },
      {
        id: 'question-match',
        type: 'MATCHING' as const,
        prompt: 'Match each term.',
        pairs: [
          { id: 'left-a', leftText: 'Alpha' },
          { id: 'left-b', leftText: 'Beta' },
        ],
        rightChoices: [
          { id: 'right-a', text: 'First' },
          { id: 'right-b', text: 'Second' },
        ],
      },
    ],
  },
  canTakeQuiz: true,
  lockedReason: null,
  attempts: [],
};

function renderSectionQuiz() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={['/student/course/course-1/section/section-1/quiz']}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/student/course/:courseId/section/:sectionId/quiz" element={<SectionQuiz />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('SectionQuiz', () => {
  it('submits multiple-choice and matching answers for automatic grading', async () => {
    const user = userEvent.setup();
    let submittedAnswers: unknown;
    server.use(
      http.get('http://localhost:5000/api/student/courses/course-1/sections/section-1/quiz', () =>
        HttpResponse.json(quizResponse),
      ),
      http.post('http://localhost:5000/api/student/courses/course-1/sections/section-1/quiz/attempts', async ({ request }) => {
        const body = await request.json() as { answers: unknown };
        submittedAnswers = body.answers;
        return HttpResponse.json({
          attempt: { id: 'attempt-1', score: 100, isPassed: true, submittedAt: new Date().toISOString() },
          passingScore: 70,
        });
      }),
    );
    renderSectionQuiz();

    expect(await screen.findByRole('heading', { name: 'Foundations Check' })).toBeInTheDocument();
    await user.click(screen.getByLabelText('This one'));
    await user.selectOptions(screen.getByLabelText('Match for Alpha'), 'right-a');
    await user.selectOptions(screen.getByLabelText('Match for Beta'), 'right-b');
    await user.click(screen.getByRole('button', { name: 'Submit quiz' }));

    expect(await screen.findByRole('heading', { name: 'Quiz passed!' })).toBeInTheDocument();
    await waitFor(() => expect(submittedAnswers).toEqual([
      {
        questionId: 'question-mc',
        type: 'MULTIPLE_CHOICE',
        selectedOptionId: 'option-correct',
      },
      {
        questionId: 'question-match',
        type: 'MATCHING',
        matches: [
          { leftId: 'left-a', rightId: 'right-a' },
          { leftId: 'left-b', rightId: 'right-b' },
        ],
      },
    ]));
  });

  it('explains why a quiz is locked until the lessons are complete', async () => {
    server.use(
      http.get('http://localhost:5000/api/student/courses/course-1/sections/section-1/quiz', () =>
        HttpResponse.json({
          ...quizResponse,
          quiz: { ...quizResponse.quiz, questions: [] },
          canTakeQuiz: false,
          lockedReason: 'Complete every lesson in this section before taking its quiz.',
        }),
      ),
    );
    renderSectionQuiz();
    expect(await screen.findByText('Complete every lesson in this section before taking its quiz.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit quiz' })).not.toBeInTheDocument();
  });
});
