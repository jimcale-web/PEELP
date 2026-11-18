import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { hasActiveAccessForCategory } from '../lib/access.js';
import type { QuizDraft, QuizSubmission } from '../validators/quiz-validation.js';

export class QuizServiceError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'QuizServiceError';
  }
}

function assertCoursePermission(
  course: { instructorId: string | null } | null,
  user: { id: string; role?: string | null },
): asserts course is { instructorId: string | null } {
  if (!course) {
    throw new QuizServiceError('Course not found.', 404);
  }
  if (user.role !== 'ADMIN' && course.instructorId !== user.id) {
    throw new QuizServiceError('You do not have permission to edit this course.', 403);
  }
}

export async function getInstructorQuiz(
  courseId: string,
  sectionId: string,
  user: { id: string; role?: string | null },
) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { instructorId: true },
  });
  assertCoursePermission(course, user);

  const section = await prisma.section.findFirst({
    where: { id: sectionId, courseId, deletedAt: null },
    select: { id: true },
  });
  if (!section) {
    throw new QuizServiceError('Section not found.', 404);
  }

  const quiz = await prisma.quiz.findUnique({
    where: { sectionId },
    select: {
      id: true,
      sectionId: true,
      title: true,
      passingScore: true,
      createdAt: true,
      updatedAt: true,
      questions: {
        orderBy: { order: 'asc' },
        select: {
          id: true,
          type: true,
          prompt: true,
          options: { orderBy: { order: 'asc' }, select: { id: true, text: true, isCorrect: true, order: true } },
          matchPairs: { orderBy: { order: 'asc' }, select: { id: true, leftText: true, rightText: true, rightId: true, order: true } },
        },
      },
    },
  });

  return { quiz };
}

export async function saveInstructorQuiz(
  courseId: string,
  sectionId: string,
  user: { id: string; role?: string | null },
  draft: QuizDraft,
) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { instructorId: true },
  });
  assertCoursePermission(course, user);

  const section = await prisma.section.findFirst({
    where: { id: sectionId, courseId, deletedAt: null },
    select: { id: true },
  });
  if (!section) {
    throw new QuizServiceError('Section not found.', 404);
  }

  const now = new Date();
  const quizId = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.quiz.findUnique({
      where: { sectionId },
      select: { id: true },
    });
    const id = existing?.id ?? randomUUID();
    if (existing) {
      await transaction.quiz.update({
        where: { id },
        data: { title: draft.title, passingScore: draft.passingScore, updatedAt: now },
      });
      await transaction.quizQuestion.deleteMany({ where: { quizId: id } });
    } else {
      await transaction.quiz.create({
        data: {
          id,
          sectionId,
          title: draft.title,
          passingScore: draft.passingScore,
          createdAt: now,
          updatedAt: now,
        },
      });
    }

    for (const [questionOrder, question] of draft.questions.entries()) {
      const questionId = randomUUID();
      await transaction.quizQuestion.create({
        data: {
          id: questionId,
          quizId: id,
          type: question.type,
          prompt: question.prompt,
          order: questionOrder,
        },
      });

      if (question.type === 'MULTIPLE_CHOICE') {
        await transaction.quizOption.createMany({
          data: question.options.map((option, order) => ({
            id: randomUUID(),
            questionId,
            text: option.text,
            isCorrect: option.isCorrect,
            order,
          })),
        });
      } else {
        await transaction.quizMatchPair.createMany({
          data: question.pairs.map((pair, order) => ({
            id: randomUUID(),
            questionId,
            leftText: pair.leftText,
            rightText: pair.rightText,
            rightId: randomUUID(),
            order,
          })),
        });
      }
    }
    return id;
  });

  return getInstructorQuiz(courseId, sectionId, user).then(({ quiz }) => {
    if (!quiz || quiz.id !== quizId) {
      throw new QuizServiceError('Unable to load the saved quiz.', 500);
    }
    return { quiz };
  });
}

async function getStudentQuizContext(courseId: string, sectionId: string, studentId: string) {
  const section = await prisma.section.findFirst({
    where: { id: sectionId, courseId, deletedAt: null },
    select: {
      id: true,
      title: true,
      course: {
        select: {
          id: true,
          categoryId: true,
          deletedAt: true,
          sections: {
            where: { deletedAt: null },
            orderBy: { order: 'asc' },
            select: {
              id: true,
              lessons: { where: { deletedAt: null }, select: { id: true } },
              quiz: { select: { id: true } },
            },
          },
        },
      },
      quiz: {
        select: {
          id: true,
          title: true,
          passingScore: true,
          questions: {
            orderBy: { order: 'asc' },
            select: {
              id: true,
              type: true,
              prompt: true,
              options: { orderBy: { order: 'asc' }, select: { id: true, text: true, isCorrect: true } },
              matchPairs: { orderBy: { order: 'asc' }, select: { id: true, leftText: true, rightText: true, rightId: true } },
            },
          },
        },
      },
    },
  });
  if (!section || section.course.deletedAt) {
    throw new QuizServiceError('Section not found.', 404);
  }

  const student = await prisma.user.findFirst({
    where: { id: studentId, role: 'STUDENT', deletedAt: null },
    select: { accessExpiresAt: true, enrolledCategoryId: true },
  });
  if (!student || !hasActiveAccessForCategory(student, section.course.categoryId)) {
    throw new QuizServiceError('Active course access is required to take this quiz.', 403);
  }
  if (!section.quiz) {
    throw new QuizServiceError('No quiz has been added to this section.', 404);
  }

  const sectionIndex = section.course.sections.findIndex((item) => item.id === sectionId);
  const previousQuizSections = section.course.sections
    .slice(0, sectionIndex)
    .filter((item) => item.quiz);
  const previousQuizIds = previousQuizSections.map((item) => item.quiz!.id);
  const passedPreviousQuizIds = previousQuizIds.length === 0
    ? []
    : await prisma.quizAttempt.findMany({
        where: {
          studentId,
          quizId: { in: previousQuizIds },
          isPassed: true,
        },
        distinct: ['quizId'],
        select: { quizId: true },
      });
  const previousLessonIds = previousQuizSections.flatMap((item) => item.lessons.map((lesson) => lesson.id));
  const previousCompletedLessonCount = previousLessonIds.length === 0
    ? 0
    : await prisma.lessonProgress.count({
        where: { studentId, lessonId: { in: previousLessonIds } },
      });
  const previousSectionsPassed = passedPreviousQuizIds.length === previousQuizIds.length
    && previousCompletedLessonCount === previousLessonIds.length;

  const lessonIds = section.course.sections[sectionIndex]?.lessons.map((lesson) => lesson.id) ?? [];
  const completedLessons = lessonIds.length === 0
    ? []
    : await prisma.lessonProgress.findMany({
        where: { studentId, lessonId: { in: lessonIds } },
        select: { lessonId: true },
      });
  const sectionLessonsComplete = completedLessons.length === lessonIds.length;
  const attempts = await prisma.quizAttempt.findMany({
    where: { quizId: section.quiz.id, studentId },
    orderBy: { submittedAt: 'desc' },
    take: 20,
    select: { id: true, score: true, isPassed: true, submittedAt: true },
  });

  return {
    section,
    quiz: section.quiz,
    attempts,
    canTakeQuiz: previousSectionsPassed && sectionLessonsComplete,
    lockedReason: !previousSectionsPassed
      ? 'Complete and pass the earlier section quizzes to unlock this section.'
      : !sectionLessonsComplete
        ? 'Complete every lesson in this section before taking its quiz.'
        : null,
  };
}

export async function getStudentQuiz(courseId: string, sectionId: string, studentId: string) {
  const context = await getStudentQuizContext(courseId, sectionId, studentId);
  const questions = context.canTakeQuiz
    ? context.quiz.questions.map((question) => ({
        id: question.id,
        type: question.type,
        prompt: question.prompt,
        options: question.type === 'MULTIPLE_CHOICE'
          ? question.options.map(({ id, text }) => ({ id, text }))
          : undefined,
        pairs: question.type === 'MATCHING'
          ? question.matchPairs.map(({ id, leftText }) => ({ id, leftText }))
          : undefined,
        rightChoices: question.type === 'MATCHING'
          ? question.matchPairs.map(({ rightId, rightText }) => ({ id: rightId, text: rightText }))
          : undefined,
      }))
    : [];
  return {
    quiz: {
      id: context.quiz.id,
      title: context.quiz.title,
      passingScore: context.quiz.passingScore,
      questions,
    },
    canTakeQuiz: context.canTakeQuiz,
    lockedReason: context.lockedReason,
    attempts: context.attempts,
  };
}

export async function submitStudentQuiz(
  courseId: string,
  sectionId: string,
  studentId: string,
  submission: QuizSubmission,
) {
  const context = await getStudentQuizContext(courseId, sectionId, studentId);
  if (!context.canTakeQuiz) {
    throw new QuizServiceError(context.lockedReason ?? 'This quiz is not available yet.', 403);
  }

  const questions = context.quiz.questions;
  const answersByQuestion = new Map(submission.answers.map((answer) => [answer.questionId, answer]));
  if (
    answersByQuestion.size !== questions.length
    || questions.some((question) => !answersByQuestion.has(question.id))
    || submission.answers.some((answer) => !questions.some((question) => question.id === answer.questionId && question.type === answer.type))
  ) {
    throw new QuizServiceError('Submit exactly one answer for every quiz question.', 400);
  }

  const gradedAnswers = questions.map((question) => {
    const answer = answersByQuestion.get(question.id)!;
    if (question.type === 'MULTIPLE_CHOICE') {
      if (answer.type !== 'MULTIPLE_CHOICE' || !question.options.some((option) => option.id === answer.selectedOptionId)) {
        throw new QuizServiceError('A selected option is invalid.', 400);
      }
      const isCorrect = question.options.some((option) => option.id === answer.selectedOptionId && option.isCorrect);
      return { questionId: question.id, answer, isCorrect };
    }

    if (answer.type !== 'MATCHING') {
      throw new QuizServiceError('A matching answer is invalid.', 400);
    }
    const leftIds = new Set(question.matchPairs.map((pair) => pair.id));
    const rightIds = new Set(question.matchPairs.map((pair) => pair.rightId));
    const submittedLeftIds = new Set(answer.matches.map((match) => match.leftId));
    const submittedRightIds = new Set(answer.matches.map((match) => match.rightId));
    if (
      answer.matches.length !== question.matchPairs.length
      || submittedLeftIds.size !== answer.matches.length
      || submittedRightIds.size !== answer.matches.length
      || [...submittedLeftIds].some((id) => !leftIds.has(id))
      || [...submittedRightIds].some((id) => !rightIds.has(id))
    ) {
      throw new QuizServiceError('Match every item exactly once.', 400);
    }
    const expectedPairs = new Map(question.matchPairs.map((pair) => [pair.id, pair.rightId]));
    const isCorrect = answer.matches.every((match) => expectedPairs.get(match.leftId) === match.rightId);
    return { questionId: question.id, answer, isCorrect };
  });

  const score = Math.round((gradedAnswers.filter((answer) => answer.isCorrect).length / questions.length) * 100);
  const isPassed = score >= context.quiz.passingScore;
  const now = new Date();
  const attempt = await prisma.quizAttempt.create({
    data: {
      id: randomUUID(),
      quizId: context.quiz.id,
      studentId,
      score,
      isPassed,
      submittedAt: now,
      answers: {
        create: gradedAnswers.map(({ questionId, answer, isCorrect }) => ({
          id: randomUUID(),
          questionId,
          answer,
          isCorrect,
        })),
      },
    },
    select: { id: true, score: true, isPassed: true, submittedAt: true },
  });
  return { attempt, passingScore: context.quiz.passingScore };
}

export async function getSectionQuizStatuses(
  studentId: string,
  sectionIds: string[],
) {
  const quizzes = await prisma.quiz.findMany({
    where: { sectionId: { in: sectionIds } },
    select: { id: true, sectionId: true, title: true, passingScore: true, _count: { select: { questions: true } } },
  });
  if (quizzes.length === 0) {
    return new Map<string, {
      id: string; title: string; passingScore: number; questionCount: number; passed: boolean; bestScore: number | null;
      attempts: number;
    }>();
  }
  const attempts = await prisma.quizAttempt.findMany({
    where: {
      studentId,
      quizId: { in: quizzes.map((quiz) => quiz.id) },
    },
    select: { quizId: true, score: true, isPassed: true },
  });
  return new Map(quizzes.map((quiz) => {
    const quizAttempts = attempts.filter((attempt) => attempt.quizId === quiz.id);
    return [quiz.sectionId, {
      id: quiz.id,
      title: quiz.title,
      passingScore: quiz.passingScore,
      questionCount: quiz._count.questions,
      passed: quizAttempts.some((attempt) => attempt.isPassed),
      bestScore: quizAttempts.length > 0 ? Math.max(...quizAttempts.map((attempt) => attempt.score)) : null,
      attempts: quizAttempts.length,
    }];
  }));
}
