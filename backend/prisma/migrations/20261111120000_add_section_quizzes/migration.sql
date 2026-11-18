CREATE TYPE "QuizQuestionType" AS ENUM ('MULTIPLE_CHOICE', 'MATCHING');

CREATE TABLE "quiz" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "passingScore" INTEGER NOT NULL DEFAULT 70,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_question" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "type" "QuizQuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "quiz_question_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_option" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "quiz_option_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_match_pair" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "leftText" TEXT NOT NULL,
    "rightText" TEXT NOT NULL,
    "rightId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "quiz_match_pair_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_attempt" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "isPassed" BOOLEAN NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_attempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quiz_attempt_answer" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answer" JSONB NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,

    CONSTRAINT "quiz_attempt_answer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "quiz_sectionId_key" ON "quiz"("sectionId");
CREATE UNIQUE INDEX "quiz_question_quizId_order_key" ON "quiz_question"("quizId", "order");
CREATE UNIQUE INDEX "quiz_option_questionId_order_key" ON "quiz_option"("questionId", "order");
CREATE UNIQUE INDEX "quiz_match_pair_rightId_key" ON "quiz_match_pair"("rightId");
CREATE UNIQUE INDEX "quiz_match_pair_questionId_order_key" ON "quiz_match_pair"("questionId", "order");
CREATE INDEX "quiz_attempt_studentId_quizId_submittedAt_idx" ON "quiz_attempt"("studentId", "quizId", "submittedAt");
CREATE INDEX "quiz_attempt_answer_attemptId_idx" ON "quiz_attempt_answer"("attemptId");

ALTER TABLE "quiz" ADD CONSTRAINT "quiz_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_question" ADD CONSTRAINT "quiz_question_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_option" ADD CONSTRAINT "quiz_option_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "quiz_question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_match_pair" ADD CONSTRAINT "quiz_match_pair_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "quiz_question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_attempt" ADD CONSTRAINT "quiz_attempt_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_attempt" ADD CONSTRAINT "quiz_attempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_attempt_answer" ADD CONSTRAINT "quiz_attempt_answer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "quiz_attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
