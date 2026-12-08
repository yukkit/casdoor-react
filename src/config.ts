import type { SignUpFormAppearance } from "./signup-form.js"

export type AuthorizationMode = "signIn" | "signUp"

export interface AuthorizationRequest {
  /** 当前需要开启登录还是注册。 */
  mode: AuthorizationMode
  /** 宿主应取消卸载后已经无效的请求。 */
  signal: AbortSignal
}

export interface ProfileSession {
  /** 宿主会话关联的 Casdoor 固定用户编号，来自已验证身份。 */
  subject: string
}

export interface AuthCardAppearance {
  /** 宿主提供的品牌标题，显示在登录与注册的主表单上方。 */
  heading?: {
    /** 接入方在标题上方显示的品牌名。 */
    brand: string
    /** 当前入口的本地化标题。 */
    title: string
    /** 可选品牌图标，与品牌名成组显示。 */
    icon?: import("react").ReactNode
    /** 对应的 Casdoor 装饰性 Text 项，存在时由这个标题替代。 */
    replacesTextItem?: string
  }
  /** 卡片底部切换登录、注册的文案。能否注册仍由 Casdoor 决定。 */
  accountLink?: {
    /** 链接前面的问题。 */
    prompt: string
    /** 链接显示的动作。 */
    label: string
  }
  /** 同时用于切换条和对应主按钮的方式名称。 */
  methods?: Partial<Record<"webAuthn" | "faceId", {
    /** 某种认证方式的短名称。 */
    label: string
    /** 发起该认证方式的按钮文本。 */
    action: string
  }>>
}

/** 可独立渲染且能自行提交操作的账号区域。 */
export type ProfileSection = "email" | "phone" | "password" | "passkeys" | "connectedAccounts" | "sessions" | "consents"

export interface CasdoorConfig {
  /** 同源 Casdoor 挂载址，例如 /identity，可使用绝对地址。 */
  baseUrl: string
  /** 签发者公开地址。只有同源代理地址和 Casdoor 的公开签发者不同时需要设置。 */
  issuer?: string
  /** 当前应用名称或 OAuth 客户端 ID，至少设置一个。 */
  application?: string
  /** 与授权请求 client_id 一致的公开客户端 ID。 */
  clientId?: string
  /** 宿主中挂载 SignIn 的地址。 */
  signInUrl: string
  /** 宿主中挂载 SignUp 的地址。 */
  signUpUrl: string
  /** 宿主中挂载 UserProfile 的地址。 */
  profileUrl: string
  /** 由宿主服务签发并绑定至当前浏览器的 OAuth 授权地址。 */
  startAuthorization: (request: AuthorizationRequest) => Promise<string>
  /** 由宿主校验其业务会话和 Casdoor 会话所指向的用户。 */
  verifyProfile?: (signal: AbortSignal) => Promise<ProfileSession>
  /** 处理站内表单完成后生成的受控站内回调地址。默认正常导航。 */
  onAuthorization?: (callback: URL) => void
  /** 资料更改后刷新宿主自己的用户资料。 */
  onProfileChange?: () => void | Promise<void>
  /** Casdoor 的语言代码，如 en 或 zh。 */
  language?: string
  /** 由宿主提供页面背景、语言入口和页脚时启用卡片布局。 */
  authCard?: AuthCardAppearance
  /** 按顺序选择 UserProfile 的自助功能。省略时展示完整的 Casdoor 资料页。 */
  profileSections?: readonly ProfileSection[]
  /** 自助区域允许显示的第三方类型，例如 WeChat、Google。省略时由 Casdoor 决定。 */
  profileProviderTypes?: readonly string[]
}

export interface ComponentProps {
  /** 宿主可用自己的样式安排组件容器。 */
  className?: string
  /** 加载 SDK 源码或应用配置时显示的内容。 */
  loading?: import("react").ReactNode
  /** 请求失败时显示的内容，retry 可重新读取当前配置。 */
  renderError?: (error: Error, retry: () => void) => import("react").ReactNode
}

export interface SignUpProps extends ComponentProps {
  /** 由宿主从其邀请入口提供的 Casdoor 邀请码。 */
  invitationCode?: string
  /** 可选的注册表单布局与宿主样式。 */
  form?: SignUpFormAppearance
}

export interface RenderSession {
  /** 当前挂载页属于哪个公开组件。 */
  mode: AuthorizationMode | "profile"
  /** 已经过 SDK 校验的供应商挂载路径。 */
  identity: URL
  /** 用于授权结果中 iss 参数的公开签发者。 */
  issuer: string
  /** 已经过 SDK 校验的 Casdoor 原生页面地址。 */
  initial: URL
  /** 原始 OAuth 回调，供三方授权和站内提交共同使用。 */
  callback?: URL
  /** 当前账号必须匹配的固定用户编号。 */
  subject?: string
  /** 宿主提供的地址与操作函数。 */
  config: CasdoorConfig
}

/** 验证同源代理边界，授权用的 Cookie 和设备验证始终属于当前网站。 */
export function identityBase(config: CasdoorConfig) {
  if (!config.application && !config.clientId) throw Error("A Casdoor application or client ID is required.")
  const identity = new URL(config.baseUrl, window.location.origin)
  if (identity.origin !== window.location.origin || identity.pathname === "/" || identity.search
      || identity.hash || identity.username || identity.password) {
    throw Error("Casdoor requires a same-origin path such as /identity.")
  }
  identity.pathname = identity.pathname.replace(/\/+$/, "")
  return identity
}

/** 宿主只签发授权请求，整个扫码和浏览器回调过程保留其原始参数。 */
export async function startRender(
  config: CasdoorConfig, mode: RenderSession["mode"], signal: AbortSignal, invitationCode?: string,
): Promise<RenderSession> {
  const identity = identityBase(config)
  const issuer = config.issuer ?? identity.href
  if (mode === "profile") {
    const profile = await config.verifyProfile?.(signal)
    if (!profile?.subject) throw Error("A verified Casdoor account session is required.")
    return { mode, identity, issuer, initial: new URL(identity.href + "/account"), subject: profile.subject, config }
  }
  const initial = new URL(await config.startAuthorization({ mode, signal }), identity.origin)
  const loginPath = mode === "signIn" ? "/login/oauth/authorize" : "/signup/oauth/authorize"
  const callback = new URL(initial.searchParams.get("redirect_uri") ?? "/", identity.origin)
  const clientId = initial.searchParams.get("client_id")
  if (initial.origin !== identity.origin || initial.pathname !== identity.pathname + loginPath
      || initial.searchParams.get("response_type") !== "code" || !clientId
      || (config.clientId && clientId !== config.clientId)
      || !initial.searchParams.get("state") || !initial.searchParams.get("nonce")
      || !initial.searchParams.get("code_challenge") || initial.searchParams.get("code_challenge_method") !== "S256"
      || callback.origin !== identity.origin || callback.pathname === "/"
      || callback.pathname.startsWith(identity.pathname + "/") || callback.hash
      || initial.username || initial.password) {
    throw Error("The host returned an invalid Casdoor authorization request.")
  }
  if (mode === "signUp" && invitationCode) initial.searchParams.set("invitationCode", invitationCode)
  return { mode, identity, issuer, initial, callback, config }
}

/** 为宿主注册页生成可直接分发的链接。Casdoor 始终负责校验码和额度。 */
export function invitationUrl(signUpUrl: string | URL, code: string, origin?: string): URL {
  const url = new URL(signUpUrl, origin)
  if (!code || code.length > 256 || !["https:", "http:"].includes(url.protocol)) {
    throw Error("A valid sign-up URL and Casdoor invitation code are required.")
  }
  url.searchParams.set("invitationCode", code)
  return url
}
