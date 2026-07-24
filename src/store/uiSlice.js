import { createSlice } from '@reduxjs/toolkit'

const uiSlice = createSlice({
  name: 'ui',
  initialState: {
    mobileMenuOpen: false,
    searchOpen: false,
    activeCategory: 'all',
    globalLoadingCount: 0,
  },
  reducers: {
    toggleMobileMenu: (state) => { state.mobileMenuOpen = !state.mobileMenuOpen },
    closeMobileMenu: (state) => { state.mobileMenuOpen = false },
    setSearchOpen: (state, action) => { state.searchOpen = action.payload },
    setActiveCategory: (state, action) => { state.activeCategory = action.payload },
    beginGlobalLoading: (state) => {
      state.globalLoadingCount += 1
    },
    endGlobalLoading: (state) => {
      state.globalLoadingCount = Math.max(0, state.globalLoadingCount - 1)
    },
    resetGlobalLoading: (state) => {
      state.globalLoadingCount = 0
    },
  },
})

export const {
  toggleMobileMenu,
  closeMobileMenu,
  setSearchOpen,
  setActiveCategory,
  beginGlobalLoading,
  endGlobalLoading,
  resetGlobalLoading,
} = uiSlice.actions
export default uiSlice.reducer
