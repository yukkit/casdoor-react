import { lazy, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom"

import { initAuthWithConfig } from "@/auth/Auth"
import { AccountProvider, useAccount } from "@/hooks/use-account"
import { ThemeProvider } from "@/hooks/use-theme"
import { useLanguageVersion } from "@/hooks/use-language"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { Loading } from "@/components/common/Loading"

import LoginPage from "@/pages/auth/LoginPage"
import SignupPage from "@/pages/auth/SignupPage"
import ForgetPage from "@/pages/auth/ForgetPage"
import UpdatePasswordPage from "@/pages/auth/UpdatePasswordPage"
import ConsentPage from "@/pages/auth/ConsentPage"
import PromptPage from "@/pages/auth/PromptPage"
import MfaSetupPage from "@/pages/auth/MfaSetupPage"
import ResultPage from "@/pages/auth/ResultPage"
import i18n from "@/i18n"
import styles from "@/index.css?inline"

import { getRoutePath, openBrowser, updateRoute } from "./browser"
import type { RenderSession } from "./config"

const AccountPage = lazy(() => import("@/pages/AccountPage"))

/** 把已校验用户交给 Casdoor 的普通用户资料组件。 */
function Account({ session }: { session: RenderSession }) {
  const { account } = useAccount()
  if (account === undefined) return <Loading />
  if (!account) return <a href={session.config.signInUrl}>{i18n.t("login:Sign In")}</a>
  return <AccountPage />
}

/** 在 SDK 自己的路由中运行原生页面和多步骤表单。 */
function NativeRoutes({ session }: { session: RenderSession }) {
  useLanguageVersion()
  const location = useLocation()
  const navigate = useNavigate()
  updateRoute(location.pathname + location.search + location.hash,
    (path, replace) => navigate(path, { replace }))
  return <Routes>
    <Route path="/login/oauth/authorize" element={<LoginPage type="code" />} />
    <Route path="/signup/oauth/authorize" element={<SignupPage />} />
    <Route path="/account" element={<Account session={session} />} />
    <Route path="/forget/:applicationName?" element={<ForgetPage />} />
    <Route path="/update-password/:applicationName?" element={<UpdatePasswordPage />} />
    <Route path="/consent/:applicationName" element={<ConsentPage />} />
    <Route path="/prompt/:applicationName?" element={<PromptPage />} />
    <Route path="/mfa/setup" element={<MfaSetupPage />} />
    <Route path="/result/:applicationName?" element={<ResultPage />} />
    <Route path="*" element={<a href={session.config.profileUrl}>{i18n.t("general:Back")}</a>} />
  </Routes>
}

/** 给原生样式和表单弹层独立的 DOM 容器，宿主直接挂载 React 组件即可。 */
export default function Renderer({ session }: { session: RenderSession }) {
  const host = useRef<HTMLDivElement>(null)
  const [mount, setMount] = useState<HTMLDivElement>()
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const element = host.current!
    const shadow = element.shadowRoot ?? element.attachShadow({ mode: "open" })
    const stylesheet = document.createElement("style")
    stylesheet.textContent = styles.replace(/:root\b/g, ":host") + `
      .min-h-screen, .min-h-\\[100dvh\\] { min-height: 0; }
      .casdoor-sdk-mount .casdoor-auth-layout { padding: 0; }
    `
    const container = document.createElement("div")
    container.className = "casdoor-sdk-mount"
    try {
      const close = openBrowser(session, container)
      initAuthWithConfig({ serverUrl: session.identity.pathname, appName: "app-built-in" })
      shadow.replaceChildren(stylesheet, container)
      setMount(container)
      return () => { close(); container.remove(); stylesheet.remove() }
    } catch {
      setFailed(true)
    }
  }, [session])
  useEffect(() => {
    if (session.config.language) void i18n.changeLanguage(session.config.language)
  }, [session.config.language])
  const initial = getRoutePath(session.initial.pathname) + session.initial.search + session.initial.hash
  return <div ref={host}>
    {failed && <p role="alert">Only one Casdoor screen can be mounted at a time.</p>}
    {mount && createPortal(
      <MemoryRouter initialEntries={[initial]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ThemeProvider><TooltipProvider delayDuration={200}>
          <AccountProvider>
            <NativeRoutes session={session} />
            <Toaster />
          </AccountProvider>
        </TooltipProvider></ThemeProvider>
      </MemoryRouter>, mount
    )}
  </div>
}
