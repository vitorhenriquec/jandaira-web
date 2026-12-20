import '@fontsource/atkinson-hyperlegible-next/latin-400.css'
import '@fontsource/atkinson-hyperlegible-next/latin-700.css'
import './styles/base.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { RoleNoticeProvider } from './accounts/RoleNoticeProvider'
import { SessionProvider } from './accounts/SessionProvider'
import { Layout } from './components/Layout'
import { Administration } from './pages/Administration'
import { ChangeRole } from './pages/ChangeRole'
import { ConfirmEmail } from './pages/ConfirmEmail'
import { CreateAccount } from './pages/CreateAccount'
import { ForgotPassword } from './pages/ForgotPassword'
import { Home } from './pages/Home'
import { MyLessons } from './pages/MyLessons'
import { NotFound } from './pages/NotFound'
import { SignIn } from './pages/SignIn'
import { SignedOut } from './pages/SignedOut'
import { Users } from './pages/Users'

const routes = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'criar-conta', element: <CreateAccount /> },
      { path: 'confirmar-email', element: <ConfirmEmail /> },
      { path: 'entrar', element: <SignIn /> },
      { path: 'esqueci-a-senha', element: <ForgotPassword /> },
      { path: 'minhas-aulas', element: <MyLessons /> },
      { path: 'administracao', element: <Administration /> },
      {
        path: 'administracao/usuarios',
        element: <RoleNoticeProvider />,
        children: [
          { index: true, element: <Users /> },
          { path: ':accountId/papel', element: <ChangeRole /> },
        ],
      },
      { path: 'voce-saiu', element: <SignedOut /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

const root = document.getElementById('root')
if (!root) throw new Error('Elemento #root não encontrado')

createRoot(root).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={routes} />
    </SessionProvider>
  </StrictMode>,
)
