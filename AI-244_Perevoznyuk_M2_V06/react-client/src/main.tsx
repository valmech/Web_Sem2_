import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import App from './App.tsx'
import { store } from './shared/state/fitnessStore'

const router = createBrowserRouter([
  { path: '/', element: <App /> },
  { path: '/resources/:resourceId', element: <App /> },
  { path: '/editor', element: <App /> },
  { path: '*', element: <App /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  </StrictMode>,
)
