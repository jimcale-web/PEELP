import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { requireInstructor } from '../middleware/require-instructor.js';
import { requireStudent } from '../middleware/require-student.js';
import {
  getInstructorQuizController,
  getStudentQuizController,
  saveInstructorQuizController,
  submitStudentQuizController,
} from '../controllers/quiz-controller.js';

export const quizzesRouter = Router();

const instructorQuizPath = '/api/instructor/courses/:courseId/sections/:sectionId/quiz';
const studentQuizPath = '/api/student/courses/:courseId/sections/:sectionId/quiz';

quizzesRouter.get(instructorQuizPath, requireAuth, requireInstructor, getInstructorQuizController);
quizzesRouter.put(instructorQuizPath, requireAuth, requireInstructor, saveInstructorQuizController);
quizzesRouter.get(studentQuizPath, requireAuth, requireStudent, getStudentQuizController);
quizzesRouter.post(`${studentQuizPath}/attempts`, requireAuth, requireStudent, submitStudentQuizController);
