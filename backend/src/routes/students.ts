import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { requireAdmin } from '../middleware/require-admin.js';
import { requireStudent } from '../middleware/require-student.js';
import { optionalAuth } from '../middleware/optional-auth.js';
import { asyncHandler } from '../lib/async-handler.js';
import { prisma } from '../lib/prisma.js';
import { computeAccessExpiresAt, hasActiveAccess, hasActiveAccessForCategory } from '../lib/access.js';
import { getSectionQuizStatuses } from '../services/quiz-service.js';

export const studentsRouter = Router();

// Admin: list students only (includes profile + access fields)
studentsRouter.get('/api/admin/students', requireAuth, requireAdmin, asyncHandler(async (_req, res) => {
  const students = await prisma.user.findMany({
    where: { role: 'STUDENT' },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
      approvalStatus: true,
      city: true,
      country: true,
      phoneNumber: true,
      enrolledCategoryId: true,
      enrolledCategory: { select: { id: true, name: true } },
      accessDuration: true,
      accessExpiresAt: true,
      createdAt: true,
      deletedAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ students });
}));

// Admin: grant category-scoped access for a fixed duration.
// A student must have both an active expiry and a matching enrolled category to
// unlock paid resources, so persist them together instead of creating a partial grant.
const setAccessDurationSchema = z.object({
  accessDuration: z.enum(['MONTHLY', 'YEARLY']),
  categoryId: z.string().min(1, 'categoryId is required.'),
});

studentsRouter.patch('/api/admin/students/:id/access', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const parsed = setAccessDurationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'accessDuration must be MONTHLY or YEARLY.' });
    return;
  }

  const { id } = req.params;
  const { accessDuration, categoryId } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (existing.role !== 'STUDENT') {
    res.status(400).json({ error: 'This endpoint is only for students.' });
    return;
  }

  const category = await prisma.category.findFirst({
    where: { id: categoryId, deletedAt: null },
    select: { id: true },
  });
  if (!category) {
    res.status(400).json({ error: 'The selected category is no longer available.' });
    return;
  }

  const now = new Date();
  const accessExpiresAt = computeAccessExpiresAt(accessDuration, now);

  const student = await prisma.user.update({
    where: { id },
    data: {
      accessDuration,
      accessExpiresAt,
      enrolledCategoryId: category.id,
      updatedAt: now,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
      city: true,
      country: true,
      phoneNumber: true,
      enrolledCategoryId: true,
      enrolledCategory: { select: { id: true, name: true } },
      accessDuration: true,
      accessExpiresAt: true,
      createdAt: true,
      deletedAt: true,
    },
  });

  res.json({ student });
}));

// Admin: set / change a student's enrolled category.
// A student's access grant only unlocks courses in this category (see
// hasActiveAccessForCategory), so this must be set for admin-created students
// since, unlike self-registration, the "Add Student" flow has no category step.
const setEnrolledCategorySchema = z.object({
  categoryId: z.string().min(1, 'categoryId is required.'),
});

studentsRouter.patch('/api/admin/students/:id/category', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const parsed = setEnrolledCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'categoryId is required.' });
    return;
  }

  const { id } = req.params;
  const { categoryId } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (existing.role !== 'STUDENT') {
    res.status(400).json({ error: 'This endpoint is only for students.' });
    return;
  }

  const category = await prisma.category.findFirst({ where: { id: categoryId, deletedAt: null } });
  if (!category) {
    res.status(400).json({ error: 'The selected category is no longer available.' });
    return;
  }

  const student = await prisma.user.update({
    where: { id },
    data: { enrolledCategoryId: category.id, updatedAt: new Date() },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
      city: true,
      country: true,
      phoneNumber: true,
      enrolledCategoryId: true,
      enrolledCategory: { select: { id: true, name: true } },
      accessDuration: true,
      accessExpiresAt: true,
      createdAt: true,
      deletedAt: true,
    },
  });

  res.json({ student });
}));

// Admin: approve or reject a student.
// Approving a student grants them an access window so they can use the platform
// right away: the admin-supplied duration is used if provided, otherwise a
// MONTHLY plan is granted by default (unless the student already has active access).
const setApprovalSchema = z.object({
  approvalStatus: z.enum(['APPROVED', 'REJECTED']),
  accessDuration: z.enum(['MONTHLY', 'YEARLY']).optional(),
});

studentsRouter.patch('/api/admin/students/:id/approval', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const parsed = setApprovalSchema.safeParse(req.body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((e) => e.message).join(' ');
    res.status(400).json({ error: message });
    return;
  }

  const { id } = req.params;
  const { approvalStatus, accessDuration } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (existing.role !== 'STUDENT') {
    res.status(400).json({ error: 'This endpoint is only for students.' });
    return;
  }

  const now = new Date();
  // On approval, grant the requested duration, or default to MONTHLY so the
  // student gets immediate access instead of hitting a "no active subscription"
  // wall — unless they already have an unexpired access window.
  const grantedDuration = approvalStatus === 'APPROVED' && !hasActiveAccess(existing.accessExpiresAt)
    ? accessDuration ?? 'MONTHLY'
    : accessDuration;

  const student = await prisma.user.update({
    where: { id },
    data: {
      approvalStatus,
      updatedAt: now,
      // Grant category-scoped access for the chosen (or default) duration on approval.
      ...(approvalStatus === 'APPROVED' && grantedDuration
        ? { accessDuration: grantedDuration, accessExpiresAt: computeAccessExpiresAt(grantedDuration, now) }
        : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
      approvalStatus: true,
      city: true,
      country: true,
      phoneNumber: true,
      enrolledCategoryId: true,
      enrolledCategory: { select: { id: true, name: true } },
      accessDuration: true,
      accessExpiresAt: true,
      createdAt: true,
      deletedAt: true,
    },
  });

  res.json({ student });
}));

// Student: browse available courses without exposing administrative fields.
studentsRouter.get('/api/student/courses', requireAuth, requireStudent, asyncHandler(async (_req, res) => {
  const courses = await prisma.course.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      instructor: { select: { id: true, name: true } },
      category: { select: { id: true, name: true } },
      _count: { select: { sections: { where: { deletedAt: null } } } },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ courses });
}));

// Student: get a single course's details for the lesson player header.
studentsRouter.get('/api/student/courses/:courseId', optionalAuth, asyncHandler(async (req, res) => {
  const { courseId } = req.params;

  const course = await prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      instructor: { select: { id: true, name: true } },
      categoryId: true,
      category: { select: { id: true, name: true } },
    },
  });

  if (!course) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }

  const student = req.user
    ? await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { accessExpiresAt: true, enrolledCategoryId: true },
      })
    : null;

  res.json({
    course,
    hasAccess: hasActiveAccessForCategory(
      { accessExpiresAt: student?.accessExpiresAt ?? null, enrolledCategoryId: student?.enrolledCategoryId ?? null },
      course.categoryId,
    ),
  });
}));

// Student: get the full course curriculum (sections → lessons → resources) for the lesson player.
// Resources are locked unless the student has an active subscription for the course's category, except free-preview videos.
studentsRouter.get('/api/student/courses/:courseId/sections', optionalAuth, asyncHandler(async (req, res) => {
  const { courseId } = req.params;

  const course = await prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { id: true, categoryId: true },
  });

  if (!course) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }

  const student = req.user
    ? await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { accessExpiresAt: true, enrolledCategoryId: true },
      })
    : null;
  const hasAccess = hasActiveAccessForCategory(
    { accessExpiresAt: student?.accessExpiresAt ?? null, enrolledCategoryId: student?.enrolledCategoryId ?? null },
    course.categoryId,
  );

  const sections = await prisma.section.findMany({
    where: { courseId, deletedAt: null },
    orderBy: { order: 'asc' },
    select: {
      id: true,
      title: true,
      description: true,
      order: true,
      lessons: {
        where: { deletedAt: null },
        orderBy: { order: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          order: true,
          resources: {
            where: { deletedAt: null },
            orderBy: { order: 'asc' },
            select: {
              id: true,
              type: true,
              url: true,
              isFree: true,
              order: true,
            },
          },
        },
      },
    },
  });

  const canTrackProgress = req.user?.role === 'STUDENT';
  const canViewQuizzes = canTrackProgress
    && !!student?.enrolledCategoryId
    && student.enrolledCategoryId === course.categoryId;
  const lessonIds = sections.flatMap((section) => section.lessons.map((lesson) => lesson.id));
  const [completedLessons, quizStatuses] = canTrackProgress
    ? await Promise.all([
        lessonIds.length > 0
          ? prisma.lessonProgress.findMany({
              where: { studentId: req.user!.id, lessonId: { in: lessonIds } },
              select: { lessonId: true },
            })
          : Promise.resolve([]),
        canViewQuizzes
          ? getSectionQuizStatuses(req.user!.id, sections.map((section) => section.id))
          : Promise.resolve(new Map()),
      ])
    : [[], new Map()];
  const completedLessonIds = new Set(completedLessons.map((progress) => progress.lessonId));
  let previousQuizSectionsPassed = true;

  // Strip the URL from any resource the student isn't entitled to view yet.
  const lockedSections = sections.map((section) => {
    const quiz = canViewQuizzes ? quizStatuses.get(section.id) ?? null : null;
    const result = {
      ...section,
      locked: canTrackProgress && !previousQuizSectionsPassed,
      quiz,
      lessons: section.lessons.map((lesson) => ({
        ...lesson,
        resources: lesson.resources.map((resource) => {
          const unlocked = hasAccess || resource.isFree;
          return {
            ...resource,
            url: unlocked ? resource.url : null,
            locked: !unlocked,
          };
        }),
      })),
    };
    if (quiz) {
      previousQuizSectionsPassed = previousQuizSectionsPassed
        && quiz.passed
        && section.lessons.every((lesson) => completedLessonIds.has(lesson.id));
    }
    return result;
  });

  res.json({
    sections: lockedSections,
    hasAccess,
    canTrackProgress,
    canViewQuizzes,
    completedLessonIds: [...completedLessonIds],
  });
}));

const lessonProgressSchema = z.object({
  completed: z.boolean(),
});

studentsRouter.put(
  '/api/student/courses/:courseId/lessons/:lessonId/progress',
  requireAuth,
  requireStudent,
  asyncHandler(async (req, res) => {
    const parsed = lessonProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'completed must be a boolean.' });
      return;
    }

    const { courseId, lessonId } = req.params;
    const course = await prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      select: { id: true, categoryId: true },
    });
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }

    const lesson = await prisma.lesson.findFirst({
      where: {
        id: lessonId,
        deletedAt: null,
        section: { courseId, deletedAt: null },
      },
      select: { id: true },
    });
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }

    const student = await prisma.user.findFirst({
      where: { id: req.user!.id, role: 'STUDENT', deletedAt: null },
      select: { accessExpiresAt: true, enrolledCategoryId: true },
    });
    if (!student || !hasActiveAccessForCategory(student, course.categoryId)) {
      res.status(403).json({ error: 'Active course access is required to update lesson progress.' });
      return;
    }

    if (parsed.data.completed) {
      const now = new Date();
      await prisma.lessonProgress.upsert({
        where: { studentId_lessonId: { studentId: req.user!.id, lessonId } },
        create: {
          id: randomUUID(),
          studentId: req.user!.id,
          lessonId,
          completedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        update: { completedAt: now, updatedAt: now },
      });
    } else {
      await prisma.lessonProgress.deleteMany({
        where: { studentId: req.user!.id, lessonId },
      });
    }

    res.json({ completed: parsed.data.completed });
  }),
);
