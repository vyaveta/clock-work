/**
 * An IP address worth showing. Sign-ins from this computer itself (in development) come
 * with an empty or loopback address, which says nothing, so those are left out.
 */
export function displayIp(ip: string | null) {
    const value = ip?.trim()
    if (!value) return null
    const unspecified = /^[0:.]+$/.test(value)
    const loopback = /^(?:::ffff:)?127\./i.test(value) || /^(?:0{0,4}:){2,7}0{0,3}1$/.test(value)
    return unspecified || loopback ? null : value
}

/** A readable name for a signed-in device, from its browser's user agent. */
export function describeDevice(userAgent: string | null) {
    const ua = userAgent ?? ""
    // Order matters: Edge and Opera also say Chrome, Chrome also says Safari,
    // iPhones also say Mac OS X and Android also says Linux.
    const browser =
        /Edg(?:e|A|iOS)?\//.test(ua) ? "Edge"
            : /OPR\/|Opera/.test(ua) ? "Opera"
                : /SamsungBrowser\//.test(ua) ? "Samsung Internet"
                    : /Firefox\/|FxiOS\//.test(ua) ? "Firefox"
                        : /Chrome\/|CriOS\//.test(ua) ? "Chrome"
                            : /Safari\//.test(ua) ? "Safari"
                                : null
    const os =
        /iPhone|iPad|iPod/.test(ua) ? "iOS"
            : /Android/.test(ua) ? "Android"
                : /Windows/.test(ua) ? "Windows"
                    : /CrOS/.test(ua) ? "ChromeOS"
                        : /Mac OS X|Macintosh/.test(ua) ? "macOS"
                            : /Linux/.test(ua) ? "Linux"
                                : null
    const mobile = /Mobi|iPhone|iPod|Android.*Mobile/.test(ua)

    const name = browser && os ? `${browser} on ${os}` : browser ?? os ?? "Unknown device"
    return { name, mobile }
}
