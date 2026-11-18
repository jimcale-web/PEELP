import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/server';
import SectionQuizBuilder from './SectionQuizBuilder';

describe('SectionQuizBuilder', () => {
  it('creates a multiple-choice quiz and saves its correct answer', async () => {
    const user = userEvent.setup();
    let savedDraft: unknown;
    server.use(
      http.get('http://localhost:5000/api/instructor/courses/course-1/sections/section-1/quiz', () =>
        HttpResponse.json({ quiz: null }),
      ),
      http.put('http://localhost:5000/api/instructor/courses/course-1/sections/section-1/quiz', async ({ request }) => {
        savedDraft = await request.json();
        return HttpResponse.json({
          quiz: {
            id: 'quiz-1',
            title: 'Unit One Quiz',
            passingScore: 80,
            questions: [{
              id: 'question-1',
              type: 'MULTIPLE_CHOICE',
              prompt: 'Which answer is correct?',
              options: [
                { id: 'option-1', text: 'Incorrect', isCorrect: false, order: 0 },
                { id: 'option-2', text: 'Correct', isCorrect: true, order: 1 },
              ],
              matchPairs: [],
            }],
          },
        });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <SectionQuizBuilder courseId="course-1" sectionId="section-1" sectionTitle="Unit One" />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Build section quiz' }));
    await screen.findByLabelText('Prompt');
    await user.clear(screen.getByLabelText('Quiz title'));
    await user.type(screen.getByLabelText('Quiz title'), 'Unit One Quiz');
    await user.clear(screen.getByLabelText('Passing score (%)'));
    await user.type(screen.getByLabelText('Passing score (%)'), '80');
    await user.type(screen.getByLabelText('Prompt'), 'Which answer is correct?');
    await user.type(screen.getByLabelText('Choice 1'), 'Incorrect');
    await user.type(screen.getByLabelText('Choice 2'), 'Correct');
    await user.click(screen.getByLabelText('Mark choice 2 correct'));
    await user.click(screen.getByRole('button', { name: 'Save quiz' }));

    await waitFor(() => expect(savedDraft).toEqual({
      title: 'Unit One Quiz',
      passingScore: 80,
      questions: [{
        type: 'MULTIPLE_CHOICE',
        prompt: 'Which answer is correct?',
        options: [
          { text: 'Incorrect', isCorrect: false },
          { text: 'Correct', isCorrect: true },
        ],
      }],
    }));
    expect(await screen.findByRole('status')).toHaveTextContent('Quiz saved.');
  });
});
