import { Hono, Context } from 'hono'
import { cors } from 'hono/cors'
import axios from 'axios'
import * as Cheerio from 'cheerio'
import * as fs from 'fs'
import { config } from 'dotenv'
config()

const storage_path = "./profiles.json"
const targets_path = "./targets.json"
const cookie = process.env.COOKIE
type Gender = "M" | "F"


type UserData = {
    uuid: string,
    attendeeTypes: string[],
    user: {
        name: string,
        title: string | null,
        bio: string | null,
        avatar: {
            fullUrl: string
        } | null,
        gender: Gender
    },
    location: {
        lat: number,
        lng: number,
        acc: number
    },
    points: number
}

type AllProfiles = {
    [userid: string]: UserData
}

type SelectedUsers = {
    male: string | null  // URL of male profile
    female: string | null  // URL of female profile
    selectedAt: number
}

function saveProfile(key: string, data: any) {
    try {
        let profiles: Record<string, any> = {}

        // Read existing data if file exists
        if (fs.existsSync(storage_path)) {
            const fileContent = fs.readFileSync(storage_path, 'utf8')
            if (fileContent.trim()) {
                profiles = JSON.parse(fileContent)
            }
        }

        // Get existing profile to preserve manually set fields like gender
        const existingProfile = profiles[key]
        let updatedData = { ...data }

        // Preserve existing gender data if it exists and new data doesn't have gender or has null gender
        if (existingProfile?.user?.gender && (!updatedData.user?.gender || updatedData.user.gender === null)) {
            if (!updatedData.user) {
                updatedData.user = {}
            }
            updatedData.user.gender = existingProfile.user.gender
            console.log(`Preserving existing gender data (${existingProfile.user.gender}) for key: ${key}`)
        }

        // Preserve existing worldid data if it exists and new data doesn't have worldid
        if (existingProfile?.user?.worldid && !updatedData.user?.worldid) {
            if (!updatedData.user) {
                updatedData.user = {}
            }
            updatedData.user.worldid = existingProfile.user.worldid
            console.log(`Preserving existing worldid data (${existingProfile.user.worldid}) for key: ${key}`)
        }

        // Add/update the profile data with timestamp
        profiles[key] = {
            ...updatedData,
            lastUpdated: new Date().toISOString(),
            cached: true
        }

        // Write back to file
        fs.writeFileSync(storage_path, JSON.stringify(profiles, null, 2))
        console.log(`Profile saved for key: ${key} in regular storage`)
    } catch (error) {
        console.error('Error saving profile:', error)
    }
}


function getProfile(key: string): any | null {
    try {
        // Check if file exists
        if (!fs.existsSync(storage_path)) {
            return null
        }

        // Read and parse the file
        const fileContent = fs.readFileSync(storage_path, 'utf8')
        if (!fileContent.trim()) {
            return null
        }

        const profiles: Record<string, any> = JSON.parse(fileContent)
        const profile = profiles[key]

        if (!profile) {
            return null
        }

        // Check if cache is still valid (optional: add expiration logic here)
        // For now, we'll return cached data regardless of age
        console.log(`Profile found in regular cache for key: ${key}`)
        return profile

    } catch (error) {
        console.error('Error reading profile:', error)
        return null
    }
}

function saveTargets(targets: SelectedUsers) {
    try {
        fs.writeFileSync(targets_path, JSON.stringify(targets, null, 2))
        console.log('Targets saved successfully')
    } catch (error) {
        console.error('Error saving targets:', error)
    }
}

function getTargets(): SelectedUsers | null {
    try {
        if (!fs.existsSync(targets_path)) {
            return null
        }

        const fileContent = fs.readFileSync(targets_path, 'utf8')
        if (!fileContent.trim()) {
            return null
        }

        return JSON.parse(fileContent)
    } catch (error) {
        console.error('Error reading targets:', error)
        return null
    }
}

function getAllProfilesWithGender(): AllProfiles {
    try {
        if (!fs.existsSync(storage_path)) {
            return {}
        }

        const fileContent = fs.readFileSync(storage_path, 'utf8')
        if (!fileContent.trim()) {
            return {}
        }

        const allProfiles: AllProfiles = JSON.parse(fileContent)

        // Filter profiles that have gender set
        const profilesWithGender: AllProfiles = {}
        for (const [key, profile] of Object.entries(allProfiles)) {
            if (profile.user?.gender && (profile.user.gender === 'M' || profile.user.gender === 'F')) {
                profilesWithGender[key] = profile
            }
        }

        return profilesWithGender
    } catch (error) {
        console.error('Error reading profiles with gender:', error)
        return {}
    }
}

// Function to fetch and parse profile data
async function fetchProfileData(url: string, userid?: string, existingProfile?: any): Promise<any | null> {
    try {
        const response = await axios.get(url, {
            headers: {
                Cookie: cookie
            },
            maxRedirects: 5,
        })

        const $ = Cheerio.load(response.data)
        const scriptTags = $('script')

        let foundData: any | null = null
        let max = scriptTags.length

        let src = ""
        let parsedData = null
        let found = false
        for (const element of scriptTags) {
            const scriptContent = $(element).text()
            console.log(scriptContent, "\n")
            if (found) {
                const rest = scriptContent.replace("self.__next_f.push([1,\"", "").replace(`\\n"])`, '')
                src += rest
            }
            if (scriptContent.includes("6:")) {
                src = scriptContent.split("6:")[1].slice(0, -3)
                found = true
            }
            try {
                parsedData = JSON.parse(src)
                break
            } catch {
                continue
            }
        }

        console.log(src)

        // Parse the combined JSON string
        try {
            let parsedArray
            try {
                // First try direct JSON.parse
                parsedArray = JSON.parse(src)
                console.log("Direct parse succeeded")
            } catch (directParseError) {
                console.log("Direct parse failed, trying manual unescape method")
                // Manually handle the escaped string
                let cleanStr = src

                // Remove outer quotes if present
                if (cleanStr.startsWith('"') && cleanStr.endsWith('"')) {
                    cleanStr = cleanStr.slice(1, -1)
                }

                // Handle various trailing patterns more comprehensively
                const trailingPatterns = [
                    ']\n"',
                    ']\n',
                    '"]\n',
                    '"]',
                    '"',
                    '\n"',
                    '\n'
                ]

                for (const pattern of trailingPatterns) {
                    if (cleanStr.endsWith(pattern)) {
                        cleanStr = cleanStr.slice(0, -pattern.length)
                        break
                    }
                }

                // Ensure the string ends properly with ]
                if (!cleanStr.endsWith(']')) {
                    // Find the last complete object/array closure
                    const lastBrace = cleanStr.lastIndexOf('}')
                    if (lastBrace !== -1) {
                        cleanStr = cleanStr.substring(0, lastBrace + 1) + ']'
                    }
                }

                // Unescape the JSON string properly - handle problematic sequences first
                cleanStr = cleanStr
                    // CRITICAL: Handle backslash-newline sequences that break JSON parsing
                    .replace(/\\\n/g, '\\n')        // Convert literal backslash-newline to escaped newline
                    .replace(/\\\r/g, '\\r')        // Convert literal backslash-carriage return
                    // Handle URL-encoded characters that might be causing issues
                    .replace(/\\u0026/g, '&')       // Fix escaped ampersands in URLs
                    .replace(/\\"/g, '"')           // Unescape quotes
                    .replace(/\\n/g, '\n')          // Unescape newlines (after fixing literal ones)
                    .replace(/\\r/g, '\r')          // Unescape carriage returns
                    .replace(/\\t/g, '\t')          // Unescape tabs
                    // Only process valid 4-digit unicode escapes, not partial ones
                    .replace(/\\u([0-9a-fA-F]{4})/g, (match, hex) => {
                        // Double-check it's a valid hex sequence
                        if (hex.length === 4 && /^[0-9a-fA-F]{4}$/.test(hex)) {
                            return String.fromCharCode(parseInt(hex, 16))
                        }
                        return match // Return original if not valid
                    })
                    .replace(/\\\\/g, '\\')         // Unescape backslashes (do this last)

                console.log("Cleaned string:", cleanStr.substring(0, 200) + "..." + cleanStr.substring(cleanStr.length - 50))

                // Additional debugging for problematic characters
                const problematicChars = cleanStr.match(/\\u[0-9a-fA-F]{0,3}[^0-9a-fA-F]|\\[^"nrt\\u]/g)
                if (problematicChars) {
                    console.log("Found potentially problematic escape sequences:", problematicChars)
                    // Try to fix common problematic patterns
                    cleanStr = cleanStr
                        .replace(/\\\n/g, '\\n')    // Fix any remaining backslash-newline
                        .replace(/\\\r/g, '\\r')    // Fix any remaining backslash-carriage return
                }

                // Additional validation before parsing
                if (!cleanStr.trim()) {
                    console.error("Cleaned string is empty")
                    return null
                }

                // Check if it looks like valid JSON structure
                if (!cleanStr.startsWith('[') || !cleanStr.endsWith(']')) {
                    console.error("Cleaned string doesn't look like a JSON array")
                    console.error("Starts with:", cleanStr.substring(0, 10))
                    console.error("Ends with:", cleanStr.substring(cleanStr.length - 10))
                    return null
                }

                try {
                    parsedArray = JSON.parse(cleanStr)
                } catch (finalParseError) {
                    console.error("Final parse error:", finalParseError)

                    // Try multiple fixes in sequence
                    let fixedStr = cleanStr
                        .replace(/,\s*}/g, '}')     // Remove trailing commas in objects
                        .replace(/,\s*]/g, ']')     // Remove trailing commas in arrays
                        // Fix any remaining literal newlines in strings (simple approach)
                        .replace(/([^\\])\n/g, '$1\\n')             // Escape unescaped newlines
                        .replace(/([^\\])\r/g, '$1\\r')             // Escape unescaped carriage returns
                        .replace(/^\n/g, '\\n')                     // Handle newlines at start
                        .replace(/^\r/g, '\\r')                     // Handle carriage returns at start
                        // Fix any remaining malformed escape sequences
                        .replace(/\\u(?![0-9a-fA-F]{4})/g, '\\\\u')  // Escape incomplete unicode sequences
                        .replace(/\\(?!["\\/bfnrtu])/g, '\\\\')      // Escape invalid escape characters (added 'u' to valid list)

                    try {
                        parsedArray = JSON.parse(fixedStr)
                        console.log("Parse succeeded after comprehensive fix")
                    } catch (ultimateError) {
                        console.error("Ultimate parse error:", ultimateError)
                        console.error("Final string sample:", fixedStr.substring(0, 200) + "...")

                        // Last resort: try to extract just the data we need using regex
                        try {
                            const dataMatch = cleanStr.match(/"uuid":"[^"]+","self":(true|false),"attendeeTypes":\[[^\]]*\],"event":\{[^}]+\},"user":\{[^}]+\}/)
                            if (dataMatch) {
                                console.log("Attempting regex extraction as last resort")
                                // This is a fallback - we'd need to implement proper extraction here
                                // For now, just return null and let the cache handle it
                            }
                        } catch (regexError) {
                            console.error("Regex extraction also failed:", regexError)
                        }

                        return null
                    }
                }
            }

            console.log("Parsed array:", parsedArray)

            // The data structure appears to be: ["$", "$L14", null, actualData]
            // So we need the element at index 3
            if (Array.isArray(parsedArray) && parsedArray.length > 3) {
                const rawUserData = parsedArray[3]
                console.log("Raw user data:", rawUserData)

                // Transform the data to match our UserData type
                foundData = {
                    uuid: rawUserData.uuid,
                    attendeeTypes: rawUserData.attendeeTypes,
                    user: {
                        name: rawUserData.user.name,
                        title: rawUserData.user.title,
                        bio: rawUserData.user.bio,
                        avatar: rawUserData.user.avatar,
                        // Preserve existing gender if available, otherwise use raw data
                        gender: existingProfile?.user?.gender || rawUserData.user.gender || null,
                    },
                    location: {
                        lat: 0,
                        lng: 0,
                        acc: 0
                    },
                    points: 0,
                    // Include additional event data that might be useful
                }
                console.log("Processed user data:", foundData)
            } else {
                console.error("Invalid array structure or missing data at index 3")
                return null
            }
        } catch (parseError) {
            console.error("Error parsing combined JSON data:", parseError)
            console.error("Failed to parse src string:", src.substring(0, 200) + "...")
            return null
        }

        return foundData
    } catch (error) {
        console.error('Error fetching profile data from URL:', url)
        console.error('Error details:', error instanceof Error ? error.message : error)

        // If it's a network error, log more details
        if (axios.isAxiosError(error)) {
            console.error('HTTP Status:', error.response?.status)
            console.error('Response headers:', error.response?.headers)
            if (error.response?.status === 403 || error.response?.status === 401) {
                console.error('Authentication may be required - check your ETH_COOKIE environment variable')
            }
        }

        return null
    }
}

const app = new Hono()

// Add CORS middleware
app.use('/*', cors({
    origin: '*',
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
}))

app.get('/', (c) => {
    return c.json({ message: 'Hello, World!' })
})

app.get('/debug', async (c) => {
    try {
        // Get all profiles
        const allProfiles = getAllProfilesWithGender()
        const targets = getTargets()

        // Count profiles by gender
        let maleCount = 0
        let femaleCount = 0
        let totalProfiles = 0

        // Get all profiles (including those without gender)
        let allProfilesData: Record<string, any> = {}
        try {
            if (fs.existsSync(storage_path)) {
                const fileContent = fs.readFileSync(storage_path, 'utf8')
                if (fileContent.trim()) {
                    allProfilesData = JSON.parse(fileContent)
                    totalProfiles = Object.keys(allProfilesData).length
                }
            }
        } catch (error) {
            console.error('Error reading all profiles for debug:', error)
        }

        // Count by gender from profiles with gender
        for (const profile of Object.values(allProfiles)) {
            if (profile.user?.gender === 'M') maleCount++
            if (profile.user?.gender === 'F') femaleCount++
        }

        // Get sample profiles for each gender
        const sampleMales = Object.entries(allProfiles)
            .filter(([_, profile]) => profile.user?.gender === 'M')
            .slice(0, 3)
            .map(([key, profile]) => ({
                id: key,
                name: profile.user?.name,
                avatar: profile.user?.avatar?.fullUrl,
                location: profile.location,
            }))

        const sampleFemales = Object.entries(allProfiles)
            .filter(([_, profile]) => profile.user?.gender === 'F')
            .slice(0, 3)
            .map(([key, profile]) => ({
                id: key,
                name: profile.user?.name,
                avatar: profile.user?.avatar?.fullUrl,
                location: profile.location,
            }))

        // Get current targets with full details
        let currentTargets: any = null
        if (targets) {
            currentTargets = {
                selectedAt: new Date(targets.selectedAt).toISOString(),
                timeSinceSelection: Date.now() - targets.selectedAt,
                male: targets.male ? {
                    url: targets.male,
                    profile: getProfile(targets.male)
                } : null,
                female: targets.female ? {
                    url: targets.female,
                    profile: getProfile(targets.female)
                } : null
            }
        }

        // System info
        const systemInfo = {
            uptime: process.uptime(),
            nodeVersion: process.version,
            platform: process.platform,
            targetSelectionInterval: TARGET_SELECTION_INTERVAL,
            nextSelectionIn: TARGET_SELECTION_INTERVAL - ((Date.now() - (targets?.selectedAt || 0)) % TARGET_SELECTION_INTERVAL)
        }

        return c.json({
            timestamp: new Date().toISOString(),
            system: systemInfo,
            profiles: {
                total: totalProfiles,
                withGender: maleCount + femaleCount,
                males: maleCount,
                females: femaleCount,
                sampleMales,
                sampleFemales
            },
            targets: currentTargets,
            storage: {
                profilesPath: storage_path,
                targetsPath: targets_path,
                profilesExists: fs.existsSync(storage_path),
                targetsExists: fs.existsSync(targets_path)
            }
        })
    } catch (error) {
        console.error('Error in debug endpoint:', error)
        return c.json({
            error: 'Debug endpoint failed',
            details: error instanceof Error ? error.message : 'Unknown error',
            timestamp: new Date().toISOString()
        }, 500)
    }
})

app.get('/profile', async (c) => {
    const url = c.req.url.split("url=")[1]
    if (!url) {
        return c.json({ error: 'URL parameter is required' }, 400)
    }

    const decodedUrl = decodeURIComponent(url)
    console.log("Fetching profile for", decodedUrl)

    // Check cache first using the full URL as key
    const cachedProfile = getProfile(decodedUrl)
    if (cachedProfile) {
        console.log("Returning cached profile for URL and refreshing in background")

        // Start background refresh (don't await)
        Promise.resolve().then(async () => {
            try {
                const response = await axios.get(decodedUrl, {
                    headers: { Cookie: cookie },
                    maxRedirects: 5,
                })
                const id = response.request.path.split("/")[2] as string
                const freshData = await fetchProfileData(`https://ethglobal.com/connect/${id}`, id, cachedProfile)

                if (freshData) {
                    console.log("Background refresh completed for URL", decodedUrl)
                    saveProfile(decodedUrl, freshData) // Save under URL key only
                } else {
                    console.log("Background refresh failed for URL", decodedUrl)
                }
            } catch (error) {
                console.error("Background refresh error for URL", decodedUrl, error)
            }
        })

        return c.json(cachedProfile)
    }

    try {
        // Add cookie and fetch with axios, following redirects
        const response = await axios.get(decodedUrl, {
            headers: {
                Cookie: cookie
            },
            maxRedirects: 5,
        })

        console.log("Following redirect to", response.request.path)
        const id = response.request.path.split("/")[2] as string

        // Check if we have cached data for this URL (converted from ID)
        const reconstructedUrl = `https://ethglobal.com/connect/${id}`
        const cachedByUrl = getProfile(reconstructedUrl)
        if (cachedByUrl) {
            // Save the same data under the original URL key for future requests
            saveProfile(decodedUrl, cachedByUrl)
            return c.json(cachedByUrl)
        }

        // Fetch fresh data directly instead of redirecting
        console.log("No cache found, fetching fresh data for ID:", id)
        const freshData = await fetchProfileData(`https://ethglobal.com/connect/${id}`, id)

        if (freshData) {
            // Save to URL cache only
            saveProfile(decodedUrl, freshData)
            return c.json(freshData)
        } else {
            return c.json({ error: 'ETHGlobal profile data not found' }, 404)
        }

    } catch (error) {
        console.error('Error fetching profile from URL:', decodedUrl, error)
        if (axios.isAxiosError(error)) {
            if (error.response?.status === 403 || error.response?.status === 401) {
                return c.json({ error: 'Authentication required - check ETH_COOKIE' }, 401)
            } else if (error.response?.status === 404) {
                return c.json({ error: 'Profile not found' }, 404)
            }
        }
        return c.json({ error: 'Failed to fetch profile data' }, 500)
    }
})

app.get('/profile/:id', async (c) => {
    const userid = c.req.param('id')
    const url = `https://ethglobal.com/connect/${userid}`

    try {
        // Check cache first using URL as key
        const cachedProfile = getProfile(url)
        if (cachedProfile) {
            // Start background refresh (don't await)
            fetchProfileData(url, userid, cachedProfile).then(freshData => {
                if (freshData) {
                    saveProfile(url, freshData)
                }
            }).catch(error => {
                console.error('Background refresh error:', error)
            })

            return c.json(cachedProfile)
        }

        // No cache found, fetch fresh data
        const freshData = await fetchProfileData(url, userid)

        if (freshData) {
            // Save to cache using URL as key
            saveProfile(url, freshData)
            return c.json(freshData)
        } else {
            return c.json({ error: 'ETHGlobal New Delhi data not found' }, 404)
        }
    } catch (error) {
        console.error('Error fetching profile:', error)
        return c.json({ error: 'Failed to fetch profile data' }, 500)
    }
})

app.post("/set-gender", async (c) => {
    try {
        const body = await c.req.json()
        const { url, gender } = body

        if (!url || !gender) {
            return c.json({ error: 'URL and gender are required' }, 400)
        }

        if (gender !== 'M' && gender !== 'F') {
            return c.json({ error: 'Gender must be "M" or "F"' }, 400)
        }

        const decodedUrl = decodeURIComponent(url)
        console.log("Setting gender for", decodedUrl, "to", gender)

        // Get existing profile data
        let profile = getProfile(decodedUrl)

        if (!profile) {
            // Try to fetch the profile first
            try {
                const response = await axios.get(decodedUrl, {
                    headers: { Cookie: cookie },
                    maxRedirects: 5,
                })
                const id = response.request.path.split("/")[2] as string
                profile = await fetchProfileData(`https://ethglobal.com/connect/${id}`, id)

                if (!profile) {
                    return c.json({ error: 'Profile not found' }, 404)
                }
            } catch (error) {
                return c.json({ error: 'Failed to fetch profile' }, 500)
            }
        }

        // Update gender
        if (!profile.user) {
            profile.user = {}
        }
        profile.user.gender = gender
        profile.lastUpdated = new Date().toISOString()

        // Save updated profile using URL as key only
        saveProfile(decodedUrl, profile)

        return c.json({ success: true, message: 'Gender updated successfully', profile })
    } catch (error) {
        console.error('Error setting gender:', error)
        return c.json({ error: 'Failed to update gender' }, 500)
    }
})

app.post("/set-location", async (c) => {
    try {
        const body = await c.req.json()
        const { url, lat, lng, acc } = body

        if (!url || lat === undefined || lng === undefined) {
            return c.json({ error: 'URL, lat, and lng are required' }, 400)
        }

        if (typeof lat !== 'number' || typeof lng !== 'number') {
            return c.json({ error: 'lat and lng must be numbers' }, 400)
        }

        const decodedUrl = decodeURIComponent(url)
        console.log("Setting location for", decodedUrl, "to", { lat, lng, acc })

        // Get existing profile data
        let profile = getProfile(decodedUrl)

        if (!profile) {
            // Try to fetch the profile first
            try {
                const response = await axios.get(decodedUrl, {
                    headers: { Cookie: cookie },
                    maxRedirects: 5,
                })
                const id = response.request.path.split("/")[2] as string
                profile = await fetchProfileData(`https://ethglobal.com/connect/${id}`, id)

                if (!profile) {
                    return c.json({ error: 'Profile not found' }, 404)
                }
            } catch (error) {
                return c.json({ error: 'Failed to fetch profile' }, 500)
            }
        }

        // Update location
        profile.location = {
            lat: lat,
            lng: lng,
            acc: acc || 0
        }
        profile.lastUpdated = new Date().toISOString()

        // Save updated profile using URL as key only
        saveProfile(decodedUrl, profile)

        return c.json({ success: true, message: 'Location updated successfully', profile })
    } catch (error) {
        console.error('Error setting location:', error)
        return c.json({ error: 'Failed to update location' }, 500)
    }
})

app.get("/get-targets", async (c) => {
    try {
        const targets = getTargets()

        if (!targets) {
            return c.json({
                male: null,
                female: null,
                selectedAt: null,
                message: 'No targets selected yet'
            })
        }

        // Get the actual profile data for the targets
        const result: any = {
            male: null,
            female: null,
            selectedAt: targets.selectedAt
        }

        if (targets.male) {
            const maleProfile = getProfile(targets.male)
            if (maleProfile) {
                result.male = {
                    url: targets.male,
                    name: maleProfile.user?.name,
                    avatar: maleProfile.user?.avatar,
                    location: maleProfile.location,
                    bio: maleProfile.user?.bio
                }
            }
        }

        if (targets.female) {
            const femaleProfile = getProfile(targets.female)
            if (femaleProfile) {
                result.female = {
                    url: targets.female,
                    name: femaleProfile.user?.name,
                    avatar: femaleProfile.user?.avatar,
                    location: femaleProfile.location,
                    bio: femaleProfile.user?.bio
                }
            }
        }

        return c.json(result)
    } catch (error) {
        console.error('Error getting targets:', error)
        return c.json({ error: 'Failed to get targets' }, 500)
    }
})

app.get("/profile-count", async (c) => {
    try {
        let totalProfiles = 0
        let maleCount = 0
        let femaleCount = 0
        let profilesWithGender = 0

        // Check if profiles file exists
        if (!fs.existsSync(storage_path)) {
            return c.json({
                total: 0,
                withGender: 0,
                males: 0,
                females: 0,
                withoutGender: 0
            })
        }

        // Read and parse the profiles file
        const fileContent = fs.readFileSync(storage_path, 'utf8')
        if (!fileContent.trim()) {
            return c.json({
                total: 0,
                withGender: 0,
                males: 0,
                females: 0,
                withoutGender: 0
            })
        }

        const allProfiles: Record<string, any> = JSON.parse(fileContent)
        totalProfiles = Object.keys(allProfiles).length

        // Count profiles by gender
        for (const profile of Object.values(allProfiles)) {
            if (profile.user?.gender) {
                profilesWithGender++
                if (profile.user.gender === 'M') {
                    maleCount++
                } else if (profile.user.gender === 'F') {
                    femaleCount++
                }
            }
        }

        const profilesWithoutGender = totalProfiles - profilesWithGender

        return c.json({
            total: totalProfiles,
            withGender: profilesWithGender,
            males: maleCount,
            females: femaleCount,
            withoutGender: profilesWithoutGender
        })
    } catch (error) {
        console.error('Error getting profile count:', error)
        return c.json({ error: 'Failed to get profile count' }, 500)
    }
})

function selectRandomTargets() {
    try {
        console.log('Selecting new targets...')
        const profilesWithGender = getAllProfilesWithGender()

        const maleProfiles: string[] = []
        const femaleProfiles: string[] = []

        // Separate profiles by gender
        for (const [key, profile] of Object.entries(profilesWithGender)) {
            if (profile.user?.gender === 'M') {
                maleProfiles.push(key)
            } else if (profile.user?.gender === 'F') {
                femaleProfiles.push(key)
            }
        }

        console.log(`Found ${maleProfiles.length} male profiles and ${femaleProfiles.length} female profiles`)

        // Select random targets
        const selectedTargets: SelectedUsers = {
            male: maleProfiles.length > 0 ? maleProfiles[Math.floor(Math.random() * maleProfiles.length)] : null,
            female: femaleProfiles.length > 0 ? femaleProfiles[Math.floor(Math.random() * femaleProfiles.length)] : null,
            selectedAt: Date.now()
        }

        console.log('Selected targets:', selectedTargets)
        saveTargets(selectedTargets)

        return selectedTargets
    } catch (error) {
        console.error('Error selecting random targets:', error)
        return null
    }
}

// Manual endpoint to trigger target selection (useful for testing)
app.post("/select-targets", async (c) => {
    try {
        const targets = selectRandomTargets()
        if (targets) {
            return c.json({ success: true, targets })
        } else {
            return c.json({ error: 'Failed to select targets' }, 500)
        }
    } catch (error) {
        console.error('Error in manual target selection:', error)
        return c.json({ error: 'Failed to select targets' }, 500)
    }
})

// Set up periodic target selection every 5 minutes (300,000 ms)
const TARGET_SELECTION_INTERVAL = 5 * 60 * 1000 // 5 minutes

// Initial target selection on startup
setTimeout(() => {
    selectRandomTargets()
}, 5000) // Wait 5 seconds after startup

// Set up recurring target selection
setInterval(() => {
    selectRandomTargets()
}, TARGET_SELECTION_INTERVAL)

console.log('Target selection system initialized - will select new targets every 5 minutes')

export default {
    port: 3001,
    fetch: app.fetch,
}