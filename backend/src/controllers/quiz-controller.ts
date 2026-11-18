import type { Request, Response } from 'express';
import { asyncHandler } from '../lib/async-handler.js';
import { getInstructorQuiz, getStudentQuiz, saveInstructorQuiz, submitStudentQuiz } from '../services/quiz-service.js';
import { quizDraftSchema, quizSubmissionSchema } from '../validators/quiz-validation.js';

function sendValidationError(res: Response, error: { issues: Array<{ message: string }> }) {
  res.status(400).json({ error: error.issues.map((issue) => issue.message).join(' ') });
}

export const getInstructorQuizController = asyncHandler(async (req: Request, res: Response) => {
  const result = await getInstructorQuiz(req.params.courseId, req.params.sectionId, req.user!);
  res.json(result);
});

export const saveInstructorQuizController = asyncHandler(async (req: Request, res: Response) => {
  const parsed = quizDraftSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }
  const result = await saveInstructorQuiz(req.params.courseId, req.params.sectionId, req.user!, parsed.data);
  res.json(result);
});

export const getStudentQuizController = asyncHandler(async (req: Request, res: Response) => {
  const result = await getStudentQuiz(req.params.courseId, req.params.sectionId, req.user!.id);
  res.json(result);
});

export const submitStudentQuizController = asyncHandler(async (req: Request, res: Response) => {
  const parsed = quizSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }
  const result = await submitStudentQuiz(
    req.params.courseId,
    req.params.sectionId,
    req.user!.id,
    parsed.data,
  );
  res.status(201).json(result);
});
