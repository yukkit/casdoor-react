import { createContext, lazy, Suspense, useContext, useEffect, useState, type ReactNode } from "react"
import { startRender, type CasdoorConfig, type ComponentProps, type RenderSession, type SignUpProps } from "./config.js"
import "./styles.css"

export { invitationUrl } from "./config.js"
export type { AuthorizationMode, AuthorizationRequest, CasdoorConfig, ComponentProps, ProfileSession, SignUpProps } from "./config.js"

const Renderer = lazy(() => import("virtual:casdoor-renderer"))
const Context = createContext<CasdoorConfig | null>(null)

/** 发布应用级 Casdoor 配置，由登录、注册与资料页复用。 */
export function CasdoorProvider({ config, children }: { config: CasdoorConfig; children: ReactNode }) {
  return <Context.Provider value={config}>{children}</Context.Provider>
}

/** 挂载 Casdoor OAuth 登录页。 */
export function SignIn(props: ComponentProps) {
  return <Entry {...props} mode="signIn" />
}

/** 挂载 Casdoor OAuth 注册页，可接收 Casdoor 邀请码。 */
export function SignUp(props: SignUpProps) {
  return <Entry {...props} mode="signUp" />
}

/** 使用已经过宿主校验的 Casdoor 会话挂载个人资料页。 */
export function UserProfile(props: ComponentProps) {
  return <Entry {...props} mode="profile" />
}

/** 组件每次挂载重新进入 Casdoor，并释放离开后的过期请求。 */
function Entry({ mode, invitationCode, className, loading, renderError }: SignUpProps & { mode: RenderSession["mode"] }) {
  const config = useContext(Context)
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState<RenderSession | Error>()
  useEffect(() => {
    if (!config) return
    const controller = new AbortController()
    // 等待一次任务循环，让开发模式的试挂载不产生多余的授权记录。
    const timer = window.setTimeout(() => {
      void startRender(config, mode, controller.signal, invitationCode)
        .then((session) => { if (!controller.signal.aborted) setReady(session) })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setReady(error instanceof Error ? error : new Error("Casdoor could not be loaded."))
        })
    }, 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [config, mode, attempt, invitationCode])
  if (!config) throw Error("Wrap Casdoor components in CasdoorProvider.")
  const placeholder = loading ?? <p role="status">Loading…</p>
  const retry = () => {
    setReady(undefined)
    setAttempt((n) => n + 1)
  }
  if (ready instanceof Error) return renderError ? renderError(ready, retry) : (
    <div role="alert">
      <p>{ready.message}</p>
      <button type="button" onClick={retry}>Retry</button>
    </div>
  )
  const session = ready?.config === config && ready.mode === mode ? ready : undefined
  return <section className={className} data-casdoor-sdk={mode}>
    {session ? <Suspense fallback={placeholder}><Renderer key={session.initial.href} session={session} /></Suspense> : placeholder}
  </section>
}
