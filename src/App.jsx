import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import SiteLayout from './components/SiteLayout.jsx'
import { ROUTES } from './config/routes.js'
import AboutPage from './interfaces/AboutPage.jsx'
import AdminLoadState from './components/AdminLoadState.jsx'
import AdminDeletedPage from './interfaces/AdminDeletedPage.jsx'
import AdminDraftsPage from './interfaces/AdminDraftsPage.jsx'
import AdminPage from './interfaces/AdminPage.jsx'
import AdminPostsPage from './interfaces/AdminPostsPage.jsx'
import AdminSchedulePage from './interfaces/AdminSchedulePage.jsx'
import AdminSettingsPage from './interfaces/AdminSettingsPage.jsx'
import AdminStatsPage from './interfaces/AdminStatsPage.jsx'
import BlogPage from './interfaces/BlogPage.jsx'
import BlogPostPage from './interfaces/BlogPostPage.jsx'
import ErrorPage from './interfaces/ErrorPage.jsx'
import FaqPage from './interfaces/FaqPage.jsx'
import HomePage from './interfaces/HomePage.jsx'
import PlansPage from './interfaces/PlansPage.jsx'
import PrivacyPage from './interfaces/PrivacyPage.jsx'

// The post editor (and its rich-text engine) loads only when an author opens it,
// so public pages never download it.
const AdminEditPostPage = lazy(() => import('./interfaces/AdminEditPostPage.jsx'))
const AdminNewPostPage = lazy(() => import('./interfaces/AdminNewPostPage.jsx'))
const editorFallback = <AdminLoadState status="loading" />

/**
 * Defines the complete route table beneath one persistent site shell.
 * main.jsx places it inside BrowserRouter and the root boundary while this
 * component keeps path matching and page selection centralized. Blog admin
 * routes nest under one guard that verifies the administrator's session, and
 * the post editor routes are code-split.
 *
 * @returns {import('react').JSX.Element} The application interface.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />
        <Route path={ROUTES.about} element={<AboutPage />} />
        <Route path={ROUTES.plans} element={<PlansPage />} />
        <Route path={ROUTES.blog} element={<BlogPage />} />
        <Route path={ROUTES.blogPost} element={<BlogPostPage />} />
        <Route path={ROUTES.admin} element={<AdminPage />}>
          <Route index element={<Navigate to={ROUTES.adminPosts} replace />} />
          <Route path={ROUTES.adminDrafts} element={<AdminDraftsPage />} />
          <Route path={ROUTES.adminSchedule} element={<AdminSchedulePage />} />
          <Route path={ROUTES.adminPosts} element={<AdminPostsPage />} />
          <Route path={ROUTES.adminStats} element={<AdminStatsPage />} />
          <Route path={ROUTES.adminDeleted} element={<AdminDeletedPage />} />
          <Route path={ROUTES.adminNewPost} element={<Suspense fallback={editorFallback}><AdminNewPostPage /></Suspense>} />
          <Route path={ROUTES.adminEditPost} element={<Suspense fallback={editorFallback}><AdminEditPostPage /></Suspense>} />
          <Route path={ROUTES.adminSettings} element={<AdminSettingsPage />} />
          <Route path="*" element={<ErrorPage error={404} />} />
        </Route>
        <Route path={ROUTES.faq} element={<FaqPage />} />
        <Route path={ROUTES.privacy} element={<PrivacyPage />} />
        <Route path={ROUTES.notFound} element={<ErrorPage error={404} />} />
      </Route>
    </Routes>
  )
}

export default App
