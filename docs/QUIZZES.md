# Section quizzes

Each section can have one quiz. Quizzes contain multiple-choice questions (one correct choice) and matching questions (two to eight pairs). Instructors can set a passing score from 1% to 100%; new quizzes default to 70%.

Students need active course access and must complete every lesson in a section before taking its quiz. A passing result unlocks the next section. Students may retry without an attempt limit. Quiz answers are graded by the server, and student quiz payloads omit answer keys.

## API

- `GET /api/instructor/courses/:courseId/sections/:sectionId/quiz` returns the instructor's quiz and answer key, or `quiz: null`.
- `PUT /api/instructor/courses/:courseId/sections/:sectionId/quiz` creates or replaces the quiz and its questions. The body contains `title`, `passingScore`, and an ordered `questions` array.
- `GET /api/student/courses/:courseId/sections/:sectionId/quiz` returns quiz questions without correct answers, eligibility, and recent attempts.
- `POST /api/student/courses/:courseId/sections/:sectionId/quiz/attempts` grades and records a student's answers.
- `PUT /api/student/courses/:courseId/lessons/:lessonId/progress` updates lesson completion. Completing lessons is required before a section quiz can be submitted.

Question definitions use either:

```json
{
  "type": "MULTIPLE_CHOICE",
  "prompt": "Which option is correct?",
  "options": [
    { "text": "Incorrect", "isCorrect": false },
    { "text": "Correct", "isCorrect": true }
  ]
}
```

or:

```json
{
  "type": "MATCHING",
  "prompt": "Match each term.",
  "pairs": [
    { "leftText": "Alpha", "rightText": "First" },
    { "leftText": "Beta", "rightText": "Second" }
  ]
}
```

The database migration is `backend/prisma/migrations/20261111120000_add_section_quizzes`. Apply it through the normal Prisma deployment migration process after configuring the backend database URL.
