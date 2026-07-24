import React from 'react'
import { useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { Navbar } from '../layout/Navbar'
import { Footer } from '../layout/Footer'
import { AuthModal } from '../auth/AuthModal'
import { AuthGateModal } from '../auth/AuthGateModal'
import { Toaster } from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'

export const Layout = ({ children }) => {
  const location = useLocation()
  const globalLoadingCount = useSelector(state => state.ui.globalLoadingCount)
  const showGlobalLoader = globalLoadingCount > 0
  
  return (
    <>
      <Toaster
        position="top-center"
        toastOptions={{
          style: { borderRadius: '12px', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: '14px' },
          success: { iconTheme: { primary: '#CA3433', secondary: '#fff' } },
        }}
      />
      
      {showGlobalLoader && (
        <div className="fixed inset-x-0 top-0 z-[60] h-1 overflow-hidden bg-transparent">
          <div className="h-full w-full animate-[pulse_1.2s_ease-in-out_infinite] bg-[#CA3433]" />
        </div>
      )}

      {/* Forced Auth Gate for Search page */}
      {location.pathname === '/search' && <AuthGateModal />}
      
      {location.pathname !== '/systemadmin' && <Navbar />}
      <AnimatePresence mode="wait">
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className={location.pathname === '/systemadmin' ? "" : "min-h-screen"}
        >
          {children}
        </motion.main>
      </AnimatePresence>
      {location.pathname === '/search' && <Footer />}
      <AuthModal />
    </>
  )
}
