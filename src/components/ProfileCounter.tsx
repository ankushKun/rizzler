import { useState, useEffect } from 'react'
import { createApiUrl, API_ENDPOINTS } from '../config/api'

interface ProfileCounts {
    total: number
    withGender: number
    males: number
    females: number
    withoutGender: number
}

const ProfileCounter: React.FC = () => {
    const [counts, setCounts] = useState<ProfileCounts | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetchProfileCounts = async () => {
        try {
            setIsLoading(true)
            setError(null)

            const response = await fetch(createApiUrl(API_ENDPOINTS.PROFILE_COUNT))

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`)
            }

            const data = await response.json()

            if (data.error) {
                throw new Error(data.error)
            }

            setCounts(data)
        } catch (err) {
            console.error('Failed to fetch profile counts:', err)
            setError(err instanceof Error ? err.message : 'Failed to fetch counts')
        } finally {
            setIsLoading(false)
        }
    }

    useEffect(() => {
        fetchProfileCounts()

        // Refresh counts every 30 seconds
        const interval = setInterval(fetchProfileCounts, 30000)

        return () => clearInterval(interval)
    }, [])

    if (isLoading && !counts) {
        return (
            <div className="profile-counter loading">
                <div className="counter-content">
                    <div className="loading-dot"></div>
                </div>
            </div>
        )
    }

    if (error) {
        return (
            <div className="profile-counter error">
                <div className="counter-content">
                    <span className="error-icon">⚠️</span>
                    <span className="error-text">Error</span>
                </div>
            </div>
        )
    }

    if (!counts) {
        return null
    }

    return (
        <div className="profile-counter">
            <div className="counter-content">
                <div className="counter-header">
                    <span className="counter-icon">👥</span>
                    <span className="counter-title">Users</span>
                </div>
                <div className="counter-stats">
                    <div className="stat-item">
                        <span className="stat-value">{counts.total}</span>
                        <span className="stat-label">Total</span>
                    </div>
                    <div className="stat-divider">|</div>
                    <div className="stat-item">
                        <span className="stat-value">{counts.males}</span>
                        <span className="stat-label">♂️</span>
                    </div>
                    <div className="stat-item">
                        <span className="stat-value">{counts.females}</span>
                        <span className="stat-label">♀️</span>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default ProfileCounter
