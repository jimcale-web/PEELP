import { z } from 'zod';

const optionSchema = z.object({
  text: z.string().trim().min(1).max(500),
  isCorrect: z.boolean(),
});

const matchingPairSchema = z.object({
  leftText: z.string().trim().min(1).max(500),
  rightText: z.string().trim().min(1).max(500),
});

const multipleChoiceSchema = z.object({
  type: z.literal('MULTIPLE_CHOICE'),
  prompt: z.string().trim().min(1).max(2000),
  options: z.array(optionSchema).min(2).max(8).refine(
    (options) => options.filter((option) => option.isCorrect).length === 1,
    'Each multiple-choice question must have exactly one correct option.',
  ),
});

const matchingSchema = z.object({
  type: z.literal('MATCHING'),
  prompt: z.string().trim().min(1).max(2000),
  pairs: z.array(matchingPairSchema).min(2).max(8),
}).refine(
  (question) =>
    new Set(question.pairs.map((pair) => pair.leftText.toLocaleLowerCase())).size === question.pairs.length
    && new Set(question.pairs.map((pair) => pair.rightText.toLocaleLowerCase())).size === question.pairs.length,
  'Matching items on each side must be unique.',
);

export const quizDraftSchema = z.object({
  title: z.string().trim().min(1).max(180),
  passingScore: z.number().int().min(1).max(100),
  questions: z.array(z.discriminatedUnion('type', [multipleChoiceSchema, matchingSchema])).min(1).max(50),
});

const multipleChoiceAnswerSchema = z.object({
  questionId: z.string().min(1),
  type: z.literal('MULTIPLE_CHOICE'),
  selectedOptionId: z.string().min(1),
});

const matchingAnswerSchema = z.object({
  questionId: z.string().min(1),
  type: z.literal('MATCHING'),
  matches: z.array(z.object({
    leftId: z.string().min(1),
    rightId: z.string().min(1),
  })).min(2).max(8),
});

export const quizSubmissionSchema = z.object({
  answers: z.array(z.discriminatedUnion('type', [multipleChoiceAnswerSchema, matchingAnswerSchema])).min(1).max(50),
});

export type QuizDraft = z.infer<typeof quizDraftSchema>;
export type QuizSubmission = z.infer<typeof quizSubmissionSchema>;
