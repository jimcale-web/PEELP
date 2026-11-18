import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ClipboardList, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import '../../styles/StudentQuizzes.css';

interface StudentCourse {
  id: string;
  title: string;
}

interface SectionQuiz {
  id: string;
  title: string;
  passingScore: number;
  questionCount: number;
  passed: boolean;
  bestScore: number | null;
  attempts: number;
}

interface CourseSection {
  id: string;
  title: string;
  lessons: { id: string }[];
  locked?: boolean;
  quiz?: SectionQuiz | null;
}

interface CourseSectionsResponse {
  sections: CourseSection[];
  hasAccess: boolean;
  canTrackProgress: boolean;
  canViewQuizzes: boolean;
  completedLessonIds: string[];
}

interface StudentQuizItem {
  courseId: string;
  courseTitle: string;
  sectionId: string;
  sectionTitle: string;
  quiz: SectionQuiz;
  hasAccess: boolean;
  isLockedByPreviousSection: boolean;
  areLessonsComplete: boolean;
}

interface StudentQuizGroup {
  courseId: string;
  courseTitle: string;
  quizzes: StudentQuizItem[];
}

async function fetchStudentQuizzes(): Promise<StudentQuizItem[]> {
  const { data: courseData } = await api.get<{ courses: StudentCourse[] }>('/student/courses');
  const courseSections = await Promise.all(courseData.courses.map(async (course) => {
    const { data } = await api.get<CourseSectionsResponse>(`/student/courses/${course.id}/sections`);
    return { course, data };
  }));

  return courseSections.flatMap(({ course, data }) => {
    if (!data.canViewQuizzes || !data.canTrackProgress) return [];
    return data.sections.flatMap((section) => {
      if (!section.quiz) return [];
      return [{
        courseId: course.id,
        courseTitle: course.title,
        sectionId: section.id,
        sectionTitle: section.title,
        quiz: section.quiz,
        hasAccess: data.hasAccess,
        isLockedByPreviousSection: section.locked ?? false,
        areLessonsComplete: section.lessons.every((lesson) => data.completedLessonIds.includes(lesson.id)),
      }];
    });
  });
}

export default function StudentQuizzes() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [search, setSearch] = useState('');
  const { data: quizzes = [], isLoading, isError } = useQuery({
    queryKey: ['student', 'quizzes'],
    queryFn: fetchStudentQuizzes,
    enabled: !isAuthLoading && user?.role === 'STUDENT',
  });

  const quizGroups = useMemo(() => {
    const groups = new Map<string, StudentQuizGroup>();
    quizzes.forEach((quiz) => {
      const group = groups.get(quiz.courseId) ?? {
        courseId: quiz.courseId,
        courseTitle: quiz.courseTitle,
        quizzes: [],
      };
      group.quizzes.push(quiz);
      groups.set(quiz.courseId, group);
    });
    return [...groups.values()];
  }, [quizzes]);

  const filteredQuizGroups = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return quizGroups;
    return quizGroups.flatMap((group) => {
      if (group.courseTitle.toLocaleLowerCase().includes(query)) return [group];
      const matchingQuizzes = group.quizzes.filter((item) =>
        [item.quiz.title, item.sectionTitle]
          .some((value) => value.toLocaleLowerCase().includes(query)),
      );
      return matchingQuizzes.length > 0 ? [{ ...group, quizzes: matchingQuizzes }] : [];
    });
  }, [quizGroups, search]);

  if (isAuthLoading) {
    return <main className="student-quizzes"><p className="student-quizzes__message">Loading your quizzes...</p></main>;
  }

  if (user?.role !== 'STUDENT') {
    return (
      <main className="student-quizzes">
        <section className="student-quizzes__empty">
          <ClipboardList size={30} aria-hidden="true" />
          <h1>Student quizzes</h1>
          <p>Sign in with a student account to see your section quizzes.</p>
          <Link className="student-quizzes__action" to="/login">Sign in</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="student-quizzes">
      <div className="student-quizzes__content">
        <header className="student-quizzes__header">
          <div className="student-quizzes__heading-icon" aria-hidden="true">
            <ClipboardList size={25} />
          </div>
          <div>
            <p className="student-quizzes__eyebrow">Your learning</p>
            <h1>Quizzes</h1>
            <p>Find section quizzes across your courses and continue where you left off.</p>
          </div>
        </header>

        <label className="student-quizzes__search">
          <span className="student-quizzes__sr-only">Search quizzes</span>
          <input
            type="search"
            placeholder="Search quizzes, courses, or sections"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        {isError && (
          <p className="student-quizzes__message student-quizzes__message--error" role="alert">
            Unable to load your quizzes. Please refresh and try again.
          </p>
        )}

        {isLoading ? (
          <p className="student-quizzes__message">Loading quizzes...</p>
        ) : filteredQuizGroups.length === 0 ? (
          <section className="student-quizzes__empty">
            <ClipboardList size={28} aria-hidden="true" />
            <h2>{quizzes.length === 0 ? 'No quizzes yet' : 'No quizzes match your search'}</h2>
            <p>
              {quizzes.length === 0
                ? 'Quizzes for your enrolled category will appear here.'
                : 'Try a different quiz, course, or section name.'}
            </p>
          </section>
        ) : (
          <div className="student-quizzes__courses" aria-label="Your quizzes by course">
            {filteredQuizGroups.map((group) => (
              <section
                className="student-quizzes__course-group"
                key={group.courseId}
                aria-labelledby={`student-quizzes-course-${group.courseId}`}
              >
                <header className="student-quizzes__course-header">
                  <h2 id={`student-quizzes-course-${group.courseId}`}>{group.courseTitle}</h2>
                  <span>{group.quizzes.length} {group.quizzes.length === 1 ? 'quiz' : 'quizzes'}</span>
                </header>
                <div className="student-quizzes__list">
                  {group.quizzes.map((item) => {
                    const isAvailable = item.hasAccess
                      && !item.isLockedByPreviousSection
                      && item.areLessonsComplete;
                    const lockReason = !item.hasAccess
                      ? 'Active course access is required'
                      : item.isLockedByPreviousSection
                        ? 'Pass the earlier section quiz first'
                        : 'Complete this section’s lessons first';

                    return (
                      <article className="student-quizzes__card" key={item.quiz.id}>
                        <div className="student-quizzes__card-main">
                          <div className="student-quizzes__card-heading">
                            <h3>{item.quiz.title}</h3>
                            <p className="student-quizzes__section">{item.sectionTitle}</p>
                          </div>
                          <div className="student-quizzes__meta">
                            <span>{item.quiz.questionCount} {item.quiz.questionCount === 1 ? 'question' : 'questions'}</span>
                            <span>Pass mark: {item.quiz.passingScore}%</span>
                            <span>{item.quiz.attempts} {item.quiz.attempts === 1 ? 'attempt' : 'attempts'}</span>
                            {item.quiz.bestScore !== null && <span>Best: {item.quiz.bestScore}%</span>}
                          </div>
                        </div>
                        <div className="student-quizzes__card-action">
                          {item.quiz.passed ? (
                            <span className="student-quizzes__status student-quizzes__status--passed">
                              <CheckCircle2 size={16} aria-hidden="true" /> Passed
                            </span>
                          ) : isAvailable ? (
                            <Link
                              className="student-quizzes__action"
                              to={`/student/course/${item.courseId}/section/${item.sectionId}/quiz`}
                            >
                              {item.quiz.attempts > 0 ? 'Retake quiz' : 'Take quiz'}
                              <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                          ) : (
                            <span className="student-quizzes__status" title={lockReason}>
                              <Lock size={15} aria-hidden="true" />
                              <span>{lockReason}</span>
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
