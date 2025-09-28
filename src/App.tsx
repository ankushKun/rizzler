import { useState, useEffect } from 'react'
import './App.css'
import NFCAuth from './components/NFCAuth'
import GenderSelection from './components/GenderSelection'
import MainScreen from './components/MainScreen'
import ProfileCounter from './components/ProfileCounter'
import { createApiUrl, API_ENDPOINTS } from './config/api'

type Gender = "M" | "F"

interface UserProfile {
  uuid: string
  user: {
    name: string
    title: string | null
    bio: string | null
    avatar: {
      fullUrl: string
    } | null
    gender: Gender | null
  }
  location: {
    lat: number
    lng: number
    acc: number
  }
  points: number
}

type AppState = 'nfc-auth' | 'gender-selection' | 'main-screen'

const STORAGE_KEY = 'rizzler_user_url'

// Helper functions for localStorage
const saveUserUrl = (url: string) => {
  try {
    localStorage.setItem(STORAGE_KEY, url)
  } catch (error) {
    console.error('Failed to save user URL to localStorage:', error)
  }
}

const getSavedUserUrl = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch (error) {
    console.error('Failed to get user URL from localStorage:', error)
    return null
  }
}

const clearSavedUserUrl = () => {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch (error) {
    console.error('Failed to clear user URL from localStorage:', error)
  }
}

function App() {
  const [appState, setAppState] = useState<AppState>('nfc-auth')
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [nfcUrl, setNfcUrl] = useState<string>('')
  const [isCheckingStoredAuth, setIsCheckingStoredAuth] = useState(true)

  // Check for saved authentication on app startup
  useEffect(() => {
    const checkStoredAuth = async () => {
      const savedUrl = getSavedUserUrl()
      if (savedUrl) {
        console.log('Found saved user URL, attempting quick auth...')
        try {
          const response = await fetch(`${createApiUrl(API_ENDPOINTS.PROFILE)}?url=${encodeURIComponent(savedUrl)}`)
          const profile = await response.json()

          if (profile && !profile.error) {
            setNfcUrl(savedUrl)
            setUserProfile(profile)

            // Check if user has gender set
            if (!profile.user?.gender) {
              setAppState('gender-selection')
            } else {
              setAppState('main-screen')
            }
            console.log('Quick auth successful')
          } else {
            console.log('Saved URL is invalid, clearing from storage')
            clearSavedUserUrl()
          }
        } catch (error) {
          console.error('Quick auth failed:', error)
          clearSavedUserUrl()
        }
      }
      setIsCheckingStoredAuth(false)
    }

    checkStoredAuth()
  }, [])

  const handleNFCScanned = async (url: string) => {
    setNfcUrl(url)
    try {
      const response = await fetch(`${createApiUrl(API_ENDPOINTS.PROFILE)}?url=${encodeURIComponent(url)}`)
      const profile = await response.json()

      if (profile && !profile.error) {
        setUserProfile(profile)

        // Save URL to localStorage for future quick auth
        saveUserUrl(url)
        console.log('User URL saved for future quick auth')

        // Check if user has gender set
        if (!profile.user?.gender) {
          setAppState('gender-selection')
        } else {
          setAppState('main-screen')
        }
      } else {
        alert('Failed to fetch profile. Please try again.')
      }
    } catch (error) {
      console.error('Failed to fetch profile:', error)
      alert('Failed to fetch profile. Please try again.')
    }
  }

  const handleGenderSelected = async (gender: Gender) => {
    if (!nfcUrl) return

    try {
      const response = await fetch(createApiUrl(API_ENDPOINTS.SET_GENDER), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: nfcUrl,
          gender: gender
        })
      })

      const result = await response.json()
      if (result.success) {
        setUserProfile(result.profile)
        setAppState('main-screen')
      } else {
        alert('Failed to set gender. Please try again.')
      }
    } catch (error) {
      console.error('Failed to set gender:', error)
      alert('Failed to set gender. Please try again.')
    }
  }

  const handleLogout = () => {
    clearSavedUserUrl()
    setUserProfile(null)
    setNfcUrl('')
    setAppState('nfc-auth')
    console.log('User logged out, stored URL cleared')
  }

  const renderCurrentScreen = () => {
    // Show loading while checking for stored authentication
    if (isCheckingStoredAuth) {
      return (
        <div className="loading-screen">
          <div className="loading-container">
            <h1>Rizzler</h1>
            <div className="loading-spinner"></div>
            <p>Checking saved authentication...</p>
          </div>
        </div>
      )
    }
    switch (appState) {
      case 'nfc-auth':
        return <NFCAuth onNFCScanned={handleNFCScanned} showManualInput={import.meta.env.MODE === 'development'} />
      case 'gender-selection':
        return <GenderSelection onGenderSelected={handleGenderSelected} />
      case 'main-screen':
        return <MainScreen userProfile={userProfile!} nfcUrl={nfcUrl} onLogout={handleLogout} />
      default:
        return <NFCAuth onNFCScanned={handleNFCScanned} showManualInput={import.meta.env.MODE === 'development'} />
    }
  }

  return (
    <div className="app">
      <ProfileCounter />
      {renderCurrentScreen()}
    </div>
  )
}

export default App
