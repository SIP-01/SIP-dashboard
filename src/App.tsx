import { Routes, Route } from 'react-router'
import { RelayConfigProvider } from '@/components/RelayConfigProvider'
import Home from './pages/Home'

export default function App() {
  return (
    <RelayConfigProvider>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </RelayConfigProvider>
  )
}
