// API configuration based on environment
const getBaseUrl = (): string => {
    // In Vite, environment variables are accessed via import.meta.env
    const isDevelopment = import.meta.env.MODE === 'development' || import.meta.env.DEV

    if (isDevelopment) {
        return 'http://localhost:3001'
    } else {
        return 'https://arweave.tech/rizzler'
    }
}

export const API_BASE_URL = getBaseUrl()

// Helper function to create full API URLs
export const createApiUrl = (endpoint: string): string => {
    // Remove leading slash if present to avoid double slashes
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint.slice(1) : endpoint
    return `${API_BASE_URL}/${cleanEndpoint}`
}

// API endpoints
export const API_ENDPOINTS = {
    PROFILE: '/profile',
    SET_GENDER: '/set-gender',
    SET_LOCATION: '/set-location',
    GET_TARGETS: '/get-targets',
    PROFILE_COUNT: '/profile-count'
} as const
