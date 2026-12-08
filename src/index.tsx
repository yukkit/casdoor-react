import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { startRender, type CasdoorConfig, type ComponentProps, type RenderSession, type SignUpProps } from "./config.js"
import "./styles.css"

export { invitationUrl } from "./config.js"
export type { AuthCardAppearance, AuthorizationMode, AuthorizationRequest, CasdoorConfig, ComponentProps, ProfileSection, ProfileSession, SignUpProps } from "./config.js"
export type { SignUpFormAppearance, SignUpFormItem, SignUpFormLayoutProps } from "./signup-form.js"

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
function Entry({ mode, invitationCode, className, loading, renderError, form }: SignUpProps & { mode: RenderSession["mode"] }) {
  const config = useContext(Context)
  const [attempt, setAttempt] = useState(0)
  const request = useMemo(() => ({ config, mode, invitationCode, attempt }), [config, mode, invitationCode, attempt])
  const [result, setResult] = useState<{ request: typeof request; value: RenderSession | Error }>()
  useEffect(() => {
    const { config, mode, invitationCode } = request
    if (!config) return
    const controller = new AbortController()
    const finish = (value: RenderSession | Error) => {
      if (!controller.signal.aborted) setResult({ request, value })
    }
    // 等待一次任务循环，让开发模式的试挂载不产生多余的授权记录。
    const timer = window.setTimeout(() => {
      void startRender(config, mode, controller.signal, invitationCode)
        .then(finish, (error: unknown) => finish(error instanceof Error ? error : new Error("Casdoor could not be loaded.")))
    }, 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [request])
  if (!config) throw Error("Wrap Casdoor components in CasdoorProvider.")
  // 宿主切换配置或邀请码时，旧表单和旧错误都不能继续显示。
  const ready = result?.request === request ? result.value : undefined
  const placeholder = loading ?? <p role="status">Loading…</p>
  const retry = () => setAttempt((n) => n + 1)
  if (ready instanceof Error) return renderError ? renderError(ready, retry) : (
    <div role="alert">
      <p>{ready.message}</p>
      <button type="button" onClick={retry}>Retry</button>
    </div>
  )
  return <section className={className} data-casdoor-sdk={mode}>
    {ready ? <Suspense fallback={placeholder}><Renderer key={ready.initial.href} session={ready} loading={loading} form={form} /></Suspense> : placeholder}
  </section>
}
