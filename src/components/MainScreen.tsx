import { useState, useEffect, useRef } from 'react'
import { createApiUrl, API_ENDPOINTS } from '../config/api'

interface UserProfile {
  uuid: string
  user: {
    name: string
    title: string | null
    bio: string | null
    avatar: {
      fullUrl: string
    } | null
    gender: 'M' | 'F' | null
  }
  location: {
    lat: number
    lng: number
    acc: number
  }
  points: number
}

interface Target {
  id: string
  name: string
  avatar: {
    fullUrl: string
  } | null
  location: {
    lat: number
    lng: number
    acc: number
  }
  bio: string | null
}

interface MainScreenProps {
  userProfile: UserProfile
  nfcUrl: string
  onLogout?: () => void
}

const MainScreen: React.FC<MainScreenProps> = ({ userProfile, nfcUrl, onLogout }) => {
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number; acc: number } | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [isCurrentUserTarget, setIsCurrentUserTarget] = useState<boolean>(false)
  const [arrowRotation, setArrowRotation] = useState(0)
  const [deviceHeading, setDeviceHeading] = useState(0)
  const [distance, setDistance] = useState<number | null>(null)
  const locationUpdateInterval = useRef<number | null>(null)
  const targetPollingInterval = useRef<number | null>(null)
  const isLocationUpdateInProgress = useRef<boolean>(false)
  const lastLocationUpdateTime = useRef<number>(0)

  // Calculate distance between two coordinates using Haversine formula
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371 // Earth's radius in kilometers
    const dLat = (lat2 - lat1) * Math.PI / 180
    const dLon = (lon2 - lon1) * Math.PI / 180
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c * 1000 // Convert to meters
  }

  // Calculate bearing from user to target
  const calculateBearing = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const dLon = (lon2 - lon1) * Math.PI / 180
    const lat1Rad = lat1 * Math.PI / 180
    const lat2Rad = lat2 * Math.PI / 180

    const y = Math.sin(dLon) * Math.cos(lat2Rad)
    const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLon)

    let bearing = Math.atan2(y, x) * 180 / Math.PI
    return (bearing + 360) % 360 // Normalize to 0-360
  }

  // Update arrow rotation based on user location, target location, and device heading
  const updateArrowRotation = () => {
    if (userLocation && target && target.location) {
      const bearing = calculateBearing(
        userLocation.lat,
        userLocation.lng,
        target.location.lat,
        target.location.lng
      )

      // Adjust for device heading to make arrow point in correct direction relative to device orientation
      const adjustedRotation = bearing - deviceHeading
      setArrowRotation(adjustedRotation)

      // Calculate distance
      const dist = calculateDistance(
        userLocation.lat,
        userLocation.lng,
        target.location.lat,
        target.location.lng
      )
      setDistance(dist)
    }
  }

  // Get user's current location
  const getCurrentLocation = (): Promise<{ lat: number; lng: number; acc: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported'))
        return
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            acc: position.coords.accuracy
          })
        },
        (error) => {
          reject(error)
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 1000
        }
      )
    })
  }

  // Send location update to backend with throttling
  const updateLocationOnServer = async (location: { lat: number; lng: number; acc: number }) => {
    const now = Date.now()
    const MIN_UPDATE_INTERVAL = 2000 // Minimum 2 seconds between requests

    // Check if a request is already in progress
    if (isLocationUpdateInProgress.current) {
      console.log('Location update already in progress, skipping...')
      return
    }

    // Check if enough time has passed since the last update
    if (now - lastLocationUpdateTime.current < MIN_UPDATE_INTERVAL) {
      console.log('Location update too frequent, skipping...')
      return
    }

    // Set the request as in progress
    isLocationUpdateInProgress.current = true
    lastLocationUpdateTime.current = now

    try {
      await fetch(createApiUrl(API_ENDPOINTS.SET_LOCATION), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: nfcUrl,
          lat: location.lat,
          lng: location.lng,
          acc: location.acc
        })
      })
      console.log('Location updated successfully')
    } catch (error) {
      console.error('Failed to update location on server:', error)
    } finally {
      // Always reset the progress flag when done (success or error)
      isLocationUpdateInProgress.current = false
    }
  }

  // Fetch current target from backend
  const fetchTarget = async () => {
    try {
      const response = await fetch(createApiUrl(API_ENDPOINTS.GET_TARGETS))
      const targets = await response.json()

      // Check if current user is one of the targets
      const currentUserGender = userProfile.user.gender === 'M' ? 'male' : 'female'
      const currentUserTarget = targets[currentUserGender]
      const isUserTarget = currentUserTarget && currentUserTarget.url === nfcUrl
      setIsCurrentUserTarget(isUserTarget)

      // Get opposite gender target
      const targetGender = userProfile.user.gender === 'M' ? 'female' : 'male'
      const targetData = targets[targetGender]

      if (targetData) {
        setTarget(targetData)
      } else {
        setTarget(null)
      }
    } catch (error) {
      console.error('Failed to fetch target:', error)
    }
  }

  // Set up device orientation listener for compass functionality
  useEffect(() => {
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.alpha !== null) {
        setDeviceHeading(event.alpha)
      }
    }

    // Request permission for iOS devices
    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      (DeviceOrientationEvent as any).requestPermission()
        .then((response: string) => {
          if (response === 'granted') {
            window.addEventListener('deviceorientation', handleOrientation)
          }
        })
        .catch(console.error)
    } else {
      // For non-iOS devices
      window.addEventListener('deviceorientation', handleOrientation)
    }

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation)
    }
  }, [])

  // Set up location tracking and target polling
  useEffect(() => {
    // Initial location fetch
    getCurrentLocation()
      .then((location) => {
        setUserLocation(location)
        updateLocationOnServer(location)
      })
      .catch((error) => {
        console.error('Failed to get initial location:', error)
        alert('Location access is required for this app to work. Please enable location services.')
      })

    // Initial target fetch
    fetchTarget()

    // Set up location updates every 1 second
    locationUpdateInterval.current = setInterval(async () => {
      try {
        const location = await getCurrentLocation()
        setUserLocation(location)
        updateLocationOnServer(location)
      } catch (error) {
        console.error('Failed to update location:', error)
      }
    }, 1000)

    // Set up target polling every 5 seconds
    targetPollingInterval.current = setInterval(() => {
      fetchTarget()
    }, 5000)

    return () => {
      if (locationUpdateInterval.current) {
        clearInterval(locationUpdateInterval.current)
      }
      if (targetPollingInterval.current) {
        clearInterval(targetPollingInterval.current)
      }
    }
  }, [nfcUrl])

  // Update arrow rotation when location or target changes
  useEffect(() => {
    updateArrowRotation()
  }, [userLocation, target, deviceHeading])

  const formatDistance = (meters: number): string => {
    if (meters < 1000) {
      return `${Math.round(meters)}m`
    } else {
      return `${(meters / 1000).toFixed(1)}km`
    }
  }

  return (
    <div className="main-screen">
      <div className="main-screen-container">
        <div className="user-info">
          <div className="user-avatar">
            {userProfile.user.avatar?.fullUrl ? (
              <img src={userProfile.user.avatar.fullUrl} alt={userProfile.user.name} />
            ) : (
              <div className="avatar-placeholder">
                {userProfile.user.gender === 'M' ? '👨' : '👩'}
              </div>
            )}
          </div>
          <h2>Welcome, {userProfile.user.name}!</h2>
          {isCurrentUserTarget && (
            <div className="target-status">
              <div className="target-badge">
                <span className="target-icon">🎯</span>
                <span className="target-text">You are a target!</span>
              </div>
              <p className="target-description">Someone is looking for you</p>
            </div>
          )}
        </div>

        {!isCurrentUserTarget && (
          <div className="compass-container">
            {target ? (
              <>
                <div className="target-info">
                  <div className="target-avatar">
                    {target.avatar?.fullUrl ? (
                      <img src={target.avatar.fullUrl} alt={target.name} />
                    ) : (
                      <div className="avatar-placeholder">
                        {userProfile.user.gender === 'M' ? '👩' : '👨'}
                      </div>
                    )}
                  </div>
                  <h3>{target.name}</h3>
                  {distance && (
                    <p className="distance">{formatDistance(distance)} away</p>
                  )}
                </div>

                <div className="compass">
                  <div className="compass-face">
                    <div
                      className="arrow"
                      style={{
                        transform: `rotate(${arrowRotation}deg)`
                      }}
                    >
                      ↑
                    </div>
                    <div className="compass-directions">
                      <div className="direction north">N</div>
                      <div className="direction east">E</div>
                      <div className="direction south">S</div>
                      <div className="direction west">W</div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="no-target">
                <p>🔍 Looking for your match...</p>
                <p>No active targets available right now</p>
              </div>
            )}
          </div>
        )}

        {isCurrentUserTarget && (
          <div className="target-waiting">
            <div className="waiting-content">
              <div className="waiting-icon">⏳</div>
              <h3>You're being hunted!</h3>
              <p>Stay put and wait for someone to find you</p>
              <div className="waiting-animation">
                <div className="pulse-ring"></div>
                <div className="pulse-ring delay-1"></div>
                <div className="pulse-ring delay-2"></div>
              </div>
            </div>
          </div>
        )}

        <div className="status-info">
          <div className="status-item">
            <span className="status-label">Location:</span>
            <span className="status-value">
              {userLocation ? '📍 Active' : '❌ Unavailable'}
            </span>
          </div>
          <div className="status-item">
            <span className="status-label">Compass:</span>
            <span className="status-value">
              {deviceHeading !== 0 ? '🧭 Active' : '❌ Unavailable'}
            </span>
          </div>
        </div>

        {onLogout && (
          <div className="logout-section">
            <button className="logout-button" onClick={onLogout}>
              🚪 Logout
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default MainScreen
