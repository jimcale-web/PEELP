import { Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './contexts/AuthContext';
import Navbar from './components/Navbar';
import AdminRoute from './components/AdminRoute';
import InstructorRoute from './components/InstructorRoute';
import AdminLayout from './components/Admin/AdminLayout';
import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import AboutPage from './pages/about';
import UserList from './pages/admin/UserList';
import StudentList from './pages/admin/StudentList';
import PendingApproval from './pages/PendingApproval';
import Rejected from './pages/Rejected';
import CourseList from './pages/admin/CourseList';
import CategoryList from './pages/admin/CategoryList';
import Reports from './pages/admin/Reports';
import InstructorDashboard from './pages/instructor/InstructorDashboard';
import CourseDetail from './pages/instructor/CourseDetail';
import CourseReport from './pages/instructor/CourseReport';
import CourseCatalog from './pages/student/CourseCatalog';
import LessonPlayer from './pages/student/LessonPlayer';
import SectionQuiz from './pages/student/SectionQuiz';
import StudentQuizzes from './pages/student/StudentQuizzes';
import './App.css';

const queryClient = new QueryClient();

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Navbar />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/courses" element={<CourseCatalog />} />
          <Route path="/course/:courseId" element={<LessonPlayer />} />
          <Route
            path="/instructor"
            element={
              <InstructorRoute>
                <InstructorDashboard />
              </InstructorRoute>
            }
          />
          <Route
            path="/instructor/course/:courseId"
            element={
              <InstructorRoute>
                <CourseDetail />
              </InstructorRoute>
            }
          />
          <Route
            path="/instructor/course/:courseId/report"
            element={
              <InstructorRoute>
                <CourseReport />
              </InstructorRoute>
            }
          />
          <Route path="/student/courses" element={<CourseCatalog />} />
          <Route path="/student/quizzes" element={<StudentQuizzes />} />
          <Route
            path="/student/course/:courseId/section/:sectionId/quiz"
            element={<SectionQuiz />}
          />
          <Route path="/student/course/:courseId" element={<LessonPlayer />} />
          <Route
            path="/admin/users"
            element={
              <AdminRoute>
                <AdminLayout>
                  <UserList />
                </AdminLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/students"
            element={
              <AdminRoute>
                <AdminLayout>
                  <StudentList />
                </AdminLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/courses"
            element={
              <AdminRoute>
                <AdminLayout>
                  <CourseList />
                </AdminLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/categories"
            element={
              <AdminRoute>
                <AdminLayout>
                  <CategoryList />
                </AdminLayout>
              </AdminRoute>
            }
          />
          <Route
            path="/admin/reports"
            element={
              <AdminRoute>
                <AdminLayout>
                  <Reports />
                </AdminLayout>
              </AdminRoute>
            }
          />
          <Route path="/pending-approval" element={<PendingApproval />} />
          <Route path="/rejected" element={<Rejected />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App