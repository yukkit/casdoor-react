/// <reference types="vite/client" />
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { CasdoorProvider, SignIn, SignUp, UserProfile, type CasdoorConfig } from "@ofnil/casdoor-react"
import "@ofnil/casdoor-react/styles.css"

/** 在宿主的会话接口读取授权地址和已验证的用户编号。 */
async function host<T>(path: string, signal?: AbortSignal, request?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...request, signal, credentials: "same-origin" })
  if (!response.ok) throw Error("A current example account session is required.")
  return response.json() as Promise<T>
}

/** 示例通过已经打包的 SDK 挂载三个组件。 */
function App() {
  const [email, setEmail] = useState("")
  const [config] = useState<CasdoorConfig>(() => ({
    baseUrl: "/identity",
    issuer: import.meta.env.VITE_CASDOOR_ISSUER,
    application: import.meta.env.VITE_CASDOOR_APPLICATION,
    clientId: import.meta.env.VITE_CASDOOR_CLIENT_ID,
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
    profileUrl: "/profile",
    language: "en",
    startAuthorization: async ({ mode, signal }) => {
      const { url } = await host<{ url: string }>("/host/start", signal, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      })
      return url
    },
    verifyProfile: async (signal) => host<{ subject: string }>("/host/profile", signal),
    onProfileChange: async () => {
      const data = await host<{ email: string }>("/host/profile")
      setEmail(data.email)
    },
  }))
  const route = location.pathname
  useEffect(() => {
    if (route === "/profile") void host<{ email: string }>("/host/profile").then((data) => setEmail(data.email)).catch(() => {})
  }, [route])
  return <main style={{ maxWidth: route === "/profile" ? 900 : 480, margin: "0 auto", padding: 16 }}>
    <h1>Casdoor React example</h1>
    <CasdoorProvider config={config}>
      {route === "/profile" ? <><p>{email}</p><UserProfile /></>
        : route === "/sign-up" ? <SignUp invitationCode={new URLSearchParams(location.search).get("invitationCode") ?? undefined} />
        : <SignIn />}
    </CasdoorProvider>
  </main>
}

createRoot(document.getElementById("root")!).render(<App />)
