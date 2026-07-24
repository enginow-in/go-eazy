import { useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'

export const useNotifications = () => {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(false)

  const sendNotification = useCallback(async ({ userId, title, message, type = 'info', link = null }) => {
    const newNotif = {
      id: 'notif-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      user_id: userId,
      title: title || 'Notification',
      message,
      type,
      link,
      is_read: false,
      created_at: new Date().toISOString()
    }

    // Try Supabase first if table exists, fallback to localStorage
    try {
      if (supabase && userId) {
        const { error } = await supabase.from('notifications').insert({
          user_id: userId,
          message: `${title ? title + ': ' : ''}${message}`,
          is_read: false
        })
        if (error) throw error
      }
    } catch (err) {
      console.warn('[useNotifications] Supabase insert fallback to localStorage:', err)
      const existing = JSON.parse(localStorage.getItem(`goeazy_notifications_${userId}`) || '[]')
      localStorage.setItem(`goeazy_notifications_${userId}`, JSON.stringify([newNotif, ...existing]))
    }

    setNotifications(prev => [newNotif, ...prev])
    return newNotif
  }, [])

  return {
    notifications,
    loading,
    sendNotification
  }
}
