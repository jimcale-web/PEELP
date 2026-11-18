import { expect, test } from '@playwright/test';

const COURSE_ID = 'course-quiz-e2e';
const SECTION_ID = 'section-quiz-e2e';

const quizUrl = `**/api/student/courses/${COURSE_ID}/sections/${SECTION_ID}/quiz`;

test.describe('Student quizzes', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/auth/get-session', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'student-quiz-e2e',
            name: 'Quiz Student',
            email: 'quiz-student@example.com',
            role: 'STUDENT',
            approvalStatus: 'APPROVED',
          },
        }),
      });
    });

    await page.route('**/api/student/courses', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          courses: [{ id: COURSE_ID, title: 'Quiz E2E Course' }],
        }),
      });
    });

    await page.route(`**/api/student/courses/${COURSE_ID}/sections`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sections: [{
            id: SECTION_ID,
            title: 'Quiz E2E Section',
            lessons: [{ id: 'lesson-quiz-e2e' }],
            locked: false,
            quiz: {
              id: 'quiz-e2e',
              title: 'Course Fundamentals Quiz',
              passingScore: 70,
              questionCount: 1,
              passed: false,
              bestScore: null,
              attempts: 0,
            },
          }],
          hasAccess: true,
          canTrackProgress: true,
          canViewQuizzes: true,
          completedLessonIds: ['lesson-quiz-e2e'],
        }),
      });
    });

    await page.route(quizUrl, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          quiz: {
            id: 'quiz-e2e',
            title: 'Course Fundamentals Quiz',
            passingScore: 70,
            questions: [{
              id: 'question-e2e',
              type: 'MULTIPLE_CHOICE',
              prompt: 'Which choice is correct?',
              options: [
                { id: 'wrong-answer', text: 'Not this answer' },
                { id: 'correct-answer', text: 'The correct answer' },
              ],
            }],
          },
          canTakeQuiz: true,
          lockedReason: null,
          attempts: [],
        }),
      });
    });

    await page.route(`${quizUrl}/attempts`, async (route) => {
      const request = route.request();
      expect(request.method()).toBe('POST');
      expect(request.postDataJSON()).toEqual({
        answers: [{
          questionId: 'question-e2e',
          type: 'MULTIPLE_CHOICE',
          selectedOptionId: 'correct-answer',
        }],
      });
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            id: 'attempt-e2e',
            score: 100,
            isPassed: true,
            submittedAt: '2026-01-01T00:00:00.000Z',
          },
          passingScore: 70,
        }),
      });
    });
  });

  test('opens a course quiz, submits an answer, and displays the result', async ({ page }) => {
    await page.goto('/student/quizzes');

    await expect(page.getByRole('heading', { name: 'Quizzes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Quiz E2E Course' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Course Fundamentals Quiz' })).toBeVisible();
    await page.getByRole('link', { name: 'Take quiz' }).click();

    await expect(page).toHaveURL(
      `/student/course/${COURSE_ID}/section/${SECTION_ID}/quiz`,
    );
    await expect(page.getByRole('heading', { name: 'Course Fundamentals Quiz' })).toBeVisible();
    await page.getByLabel('The correct answer').check();
    await page.getByRole('button', { name: 'Submit quiz' }).click();

    await expect(page.getByRole('heading', { name: 'Quiz passed!' })).toBeVisible();
    await expect(page.getByText('Your score:')).toContainText('100%');
  });
});
