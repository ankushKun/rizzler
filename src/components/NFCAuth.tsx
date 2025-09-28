import { useState } from 'react'

interface NFCAuthProps {
    onNFCScanned: (url: string) => void
    showManualInput?: boolean
}

const NFCAuth: React.FC<NFCAuthProps> = ({ onNFCScanned, showManualInput = true }) => {
    const [isScanning, setIsScanning] = useState(false)
    const [manualUrl, setManualUrl] = useState('')

    const startNFCScanning = async () => {
        setIsScanning(true)

        try {
            // Check if Web NFC API is available
            if ('NDEFReader' in window) {
                const ndef = new (window as any).NDEFReader()

                await ndef.scan()
                console.log('NFC scan started')

                ndef.addEventListener('reading', ({ message }: any) => {
                    console.log('NFC tag detected:', message)

                    for (const record of message.records) {
                        if (record.recordType === 'url') {
                            const url = new TextDecoder().decode(record.data)
                            console.log('URL found:', url)
                            onNFCScanned(url)
                            setIsScanning(false)
                            return
                        }

                        // Also check for text records that might contain URLs
                        if (record.recordType === 'text') {
                            const text = new TextDecoder().decode(record.data)
                            console.log('Text found:', text)
                            if (text.startsWith('http')) {
                                onNFCScanned(text)
                                setIsScanning(false)
                                return
                            }
                        }
                    }
                })

                ndef.addEventListener('readingerror', () => {
                    console.error('NFC reading error')
                    setIsScanning(false)
                    alert('NFC reading error. Please try again.')
                })

            } else {
                console.log('Web NFC not supported')
                alert('NFC not supported on this device. Please enter URL manually.')
                setIsScanning(false)
            }
        } catch (error) {
            console.error('NFC scan failed:', error)
            setIsScanning(false)
            alert('NFC scan failed. Please try again or enter URL manually.')
        }
    }

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (manualUrl.trim()) {
            onNFCScanned(manualUrl.trim())
        }
    }

    return (
        <div className="nfc-auth">
            <div className="nfc-auth-container">
                <h1>Rizzler</h1>
                <p>Scan your NFC tag to authenticate</p>

                <div className="nfc-scanner">
                    {!isScanning ? (
                        <button
                            className="scan-button"
                            onClick={startNFCScanning}
                        >
                            📱 Scan NFC Tag
                        </button>
                    ) : (
                        <div className="scanning-indicator">
                            <div className="pulse-animation"></div>
                            <p>Hold your device near the NFC tag...</p>
                            <button
                                className="cancel-button"
                                onClick={() => setIsScanning(false)}
                            >
                                Cancel
                            </button>
                        </div>
                    )}
                </div>

                {showManualInput && (
                    <div className="manual-input">
                        <p>Or enter URL manually:</p>
                        <form onSubmit={handleManualSubmit}>
                            <input
                                type="url"
                                value={manualUrl}
                                onChange={(e) => setManualUrl(e.target.value)}
                                placeholder="https://ethglobal.com/connect/..."
                                className="url-input"
                            />
                            <button type="submit" className="submit-button">
                                Continue
                            </button>
                        </form>
                    </div>
                )}
            </div>
        </div>
    )
}

export default NFCAuth
