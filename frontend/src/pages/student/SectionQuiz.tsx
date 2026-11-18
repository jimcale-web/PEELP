import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeft, CheckCircle2, Loader2, Lock, XCircle } from 'lucide-react';
import api from '../../services/api';
import '../../styles/SectionQuiz.css';

interface QuizQuestion {
  id: string;
  type: 'MULTIPLE_CHOICE' | 'MATCHING';
  prompt: string;
  options?: { id: string; text: string }[];
  pairs?: { id: string; leftText: string }[];
  rightChoices?: { id: string; text: string }[];
}

interface QuizData {
  quiz: {
    id: string;
    title: string;
    passingScore: number;
    questions: QuizQuestion[];
  };
  canTakeQuiz: boolean;
  lockedReason: string | null;
  attempts: { id: string; score: number; isPassed: boolean; submittedAt: string }[];
}

interface QuizAttemptResult {
  attempt: { id: string; score: number; isPassed: boolean; submittedAt: string };
  passingScore: number;
}

function shuffle<T,>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export default function SectionQuiz() {
  const { courseId, sectionId } = useParams<{ courseId: string; sectionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [selectedMatches, setSelectedMatches] = useState<Record<string, Record<string, string>>>({});
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const quizQuery = useQuery({
    queryKey: ['student', 'section-quiz', courseId, sectionId],
    queryFn: async () => {
      const response = await api.get<QuizData>(
        `/student/courses/${courseId}/sections/${sectionId}/quiz`,
      );
      return response.data;
    },
    enabled: !!courseId && !!sectionId,
  });
  const questions = useMemo(() => quizQuery.data?.quiz.questions ?? [], [quizQuery.data]);
  const shuffledChoices = useMemo(
    () => new Map(questions.filter((question) => question.type === 'MATCHING')
      .map((question) => [question.id, shuffle(question.rightChoices ?? [])])),
    [questions],
  );

  const canSubmit = questions.length > 0 && questions.every((question) => {
    if (question.type === 'MULTIPLE_CHOICE') return !!selectedOptions[question.id];
    const pairs = question.pairs ?? [];
    const matches = selectedMatches[question.id] ?? {};
    return pairs.length > 0
      && pairs.every((pair) => !!matches[pair.id])
      && new Set(Object.values(matches)).size === pairs.length;
  });

  const submitQuiz = async () => {
    if (!courseId || !sectionId || !canSubmit || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const answers = questions.map((question) => question.type === 'MULTIPLE_CHOICE'
        ? {
            questionId: question.id,
            type: question.type,
            selectedOptionId: selectedOptions[question.id],
          }
        : {
            questionId: question.id,
            type: question.type,
            matches: (question.pairs ?? []).map((pair) => ({
              leftId: pair.id,
              rightId: selectedMatches[question.id]?.[pair.id],
            })),
          });
      const response = await api.post<QuizAttemptResult>(
        `/student/courses/${courseId}/sections/${sectionId}/quiz/attempts`,
        { answers },
      );
      setResult(response.data);
      await queryClient.invalidateQueries({ queryKey: ['student', 'course', courseId, 'sections'] });
      await queryClient.invalidateQueries({ queryKey: ['student', 'section-quiz', courseId, sectionId] });
    } catch (submitError: unknown) {
      if (axios.isAxiosError(submitError)) {
        setError(submitError.response?.data?.error ?? 'Unable to submit your quiz.');
      } else {
        setError(submitError instanceof Error ? submitError.message : 'Unable to submit your quiz.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const retryQuiz = () => {
    setSelectedOptions({});
    setSelectedMatches({});
    setResult(null);
    setError('');
  };

  if (quizQuery.isPending) {
    return <main className="section-quiz"><p><Loader2 className="section-quiz__spinner" /> Loading quiz…</p></main>;
  }

  if (quizQuery.isError || !quizQuery.data) {
    const message = axios.isAxiosError(quizQuery.error)
      ? quizQuery.error.response?.data?.error ?? 'Unable to load this quiz.'
      : 'Unable to load this quiz.';
    return (
      <main className="section-quiz">
        <p className="section-quiz__error" role="alert">{message}</p>
        {courseId && <Link className="section-quiz__back" to={`/student/course/${courseId}`}><ArrowLeft size={17} /> Back to course</Link>}
      </main>
    );
  }

  const { quiz, canTakeQuiz: isUnlocked, lockedReason, attempts } = quizQuery.data;

  return (
    <main className="section-quiz">
      <Link className="section-quiz__back" to={`/student/course/${courseId}`}><ArrowLeft size={17} /> Back to course</Link>
      <header className="section-quiz__header">
        <p>Section quiz</p>
        <h1>{quiz.title}</h1>
        <span>Pass mark: {quiz.passingScore}% · {quiz.questions.length} questions</span>
      </header>

      {!isUnlocked ? (
        <div className="section-quiz__locked" role="status">
          <Lock size={22} />
          <p>{lockedReason ?? 'This quiz is not available yet.'}</p>
        </div>
      ) : result ? (
        <section className={`section-quiz__result${result.attempt.isPassed ? ' is-passed' : ' is-failed'}`} aria-live="polite">
          {result.attempt.isPassed ? <CheckCircle2 size={32} /> : <XCircle size={32} />}
          <h2>{result.attempt.isPassed ? 'Quiz passed!' : 'Keep practicing'}</h2>
          <p>Your score: <strong>{result.attempt.score}%</strong></p>
          <p>{result.attempt.isPassed
            ? 'The next section is now unlocked.'
            : `You need ${result.passingScore}% to pass. You can try again whenever you are ready.`}
          </p>
          <div className="section-quiz__result-actions">
            <button type="button" onClick={retryQuiz}>Retake quiz</button>
            <button type="button" className="section-quiz__secondary" onClick={() => navigate(`/student/course/${courseId}`)}>
              Return to course
            </button>
          </div>
        </section>
      ) : (
        <>
          {questions.map((question, questionIndex) => (
            <fieldset className="section-quiz__question" key={question.id}>
              <legend>{questionIndex + 1}. {question.prompt}</legend>
              {question.type === 'MULTIPLE_CHOICE' ? (
                <div className="section-quiz__choices">
                  {(question.options ?? []).map((option) => (
                    <label className="section-quiz__choice" key={option.id}>
                      <input
                        type="radio"
                        name={question.id}
                        value={option.id}
                        checked={selectedOptions[question.id] === option.id}
                        onChange={() => setSelectedOptions((current) => ({ ...current, [question.id]: option.id }))}
                      />
                      <span>{option.text}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="section-quiz__matches">
                  {(question.pairs ?? []).map((pair) => (
                    <label className="section-quiz__match" key={pair.id}>
                      <span>{pair.leftText}</span>
                      <select
                        aria-label={`Match for ${pair.leftText}`}
                        value={selectedMatches[question.id]?.[pair.id] ?? ''}
                        onChange={(event) => setSelectedMatches((current) => ({
                          ...current,
                          [question.id]: {
                            ...current[question.id],
                            [pair.id]: event.target.value,
                          },
                        }))}
                      >
                        <option value="">Choose a match</option>
                        {(shuffledChoices.get(question.id) ?? []).map((choice) => {
                          const usedByAnotherPair = Object.entries(selectedMatches[question.id] ?? {})
                            .some(([leftId, rightId]) => leftId !== pair.id && rightId === choice.id);
                          return (
                            <option key={choice.id} value={choice.id} disabled={usedByAnotherPair}>
                              {choice.text}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          ))}
          {error && <p className="section-quiz__error" role="alert">{error}</p>}
          <button className="section-quiz__submit" type="button" disabled={!canSubmit || submitting} onClick={submitQuiz}>
            {submitting ? 'Grading…' : 'Submit quiz'}
          </button>
        </>
      )}

      {attempts.length > 0 && (
        <section className="section-quiz__history">
          <h2>Recent attempts</h2>
          <ul>
            {attempts.map((attempt) => (
              <li key={attempt.id}>
                <span>{new Date(attempt.submittedAt).toLocaleString()}</span>
                <strong>{attempt.score}%</strong>
                <span>{attempt.isPassed ? 'Passed' : 'Not passed'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
