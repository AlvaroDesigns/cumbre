import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import Client from './client'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Client />
  </StrictMode>,
)
